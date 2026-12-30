/* SPDX-License-Identifier: GPL-3.0-or-later
 * studio_rt.c - Sound Studio (.ohx) dispatcher and engine import stubs for studio_host.
 *
 * Compiled with sharc-cc -Os -ffast-math -fwcet-safe.
 * Keeps per-instance state inside the HX Stomp primitive's DM block (I0) and
 * bump-allocates external delay/table buffers from the instance's SDRAM block (I3).
 */
#include <stdint.h>

#ifndef STUDIO_BLOCK
#define STUDIO_BLOCK 32u
#endif

#ifndef STUDIO_MAX_KNOBS
#define STUDIO_MAX_KNOBS 8u
#endif

#ifndef STUDIO_CLAMP
#define STUDIO_CLAMP 1.0f
#endif

#define PF_SMOOTH   1u
#define PF_INT      2u
#define PF_TEMPO    4u

#define MEM_INT     0u
#define MEM_EXT     1u

#define TP_MAX_TRIG 4u
#define TP_UNITS_PER_STEP 720000000u

typedef struct blk_param {
    float min, max, def;
    uint32_t flags;
} blk_param;

typedef struct blk_class {
    uint32_t type;
    uint32_t n_in, n_out;
    uint32_t n_params;
    const blk_param *params;
    uint32_t state_size;
    int (*init)(void *st);
    void (*param)(void *st, uint32_t idx, float v);
    void (*process)(void *st, float *const *in, float *const *out, uint32_t n);
    void (*event)(void *st, uint32_t kind, const uint32_t *a, uint32_t n);
    void (*reset)(void *st);
    int (*idle)(void *st);
} blk_class;

typedef struct transport {
    uint32_t playing;
    float bpm;
    float swing;
    uint32_t step;
    float frac;
    float inc;
    uint32_t trig_n;
    uint32_t trig_off[TP_MAX_TRIG];
    uint32_t trig_step[TP_MAX_TRIG];
    uint32_t started;
    uint32_t rem;
    uint32_t mbpm;
    int32_t slew, adj;
    uint32_t sw_step;
} transport;

typedef union { float f; uint32_t u; int32_t i; } fu32;

/* Patched by the offline relocator to point at the relocated module's blk_class
 * and external SDRAM word count. Non-zero sentinels keep them in .data (SHT_PROGBITS). */
const blk_class *studio_mod_class = (const blk_class *)0x1u;
uint32_t studio_mod_sdram_words = 0xFFFFFFFFu;

/* Active instance's SDRAM bump allocator state (valid during init()). */
static uint32_t cur_sdr_ptr;
static uint32_t cur_sdr_end;
static uint32_t cur_sdr_zeroed_end;

/* Transport (default 120 BPM). */
transport g_tp = {
    1u,
    120.0f,
    0.0f,
    0u,
    0.0f,
    120000.0f / 720000000.0f,
    0u,
    {0u, 0u, 0u, 0u},
    {0u, 0u, 0u, 0u},
    0u,
    0u,
    120000u,
    0, 0,
    0u
};

float studio_meters[4];

/* ---- Engine service import stubs ---- */

void mem_zero(void *p, uint32_t words)
{
    uint32_t *w = (uint32_t *)p;
    uint32_t i;
    for (i = 0; i < words; i++)
        w[i] = 0u;
}

uint32_t mem_region_words(uint32_t region)
{
    return region == MEM_INT ? 0u : (cur_sdr_end - cur_sdr_ptr);
}

void *mem_alloc_raw(uint32_t sz, uint32_t region)
{
    uint32_t words = (sz / sizeof(uint32_t) + 1u) & ~1u;
    uint32_t at = cur_sdr_ptr;
    if (region == MEM_INT)
        return 0;
    if (words > cur_sdr_end - cur_sdr_ptr)
        return 0;
    cur_sdr_ptr = at + words;
    return (void *)at;
}

void *mem_alloc(uint32_t sz, uint32_t region)
{
    void *p = mem_alloc_raw(sz, region);
    if (p) {
        uint32_t words = sz / sizeof(uint32_t);
        if ((uint32_t)p + words > cur_sdr_zeroed_end)
            mem_zero(p, words);
    }
    return p;
}

void *mem_alloc_hot(uint32_t sz, float **slot)
{
    *slot = (float *)mem_alloc(sz, MEM_EXT);
    return *slot;
}

float hf(uint32_t u)
{
    fu32 x;
    if (((u >> 23) & 0xFFu) == 0xFFu)
        return 0.0f;
    x.u = u;
    return x.f;
}

float hf01(uint32_t u)
{
    float x = hf(u);
    if (x < 0.0f) return 0.0f;
    if (x > 1.0f) return 1.0f;
    return x;
}

void mod_meters(const float *v, uint32_t n)
{
    uint32_t i;
    for (i = 0; i < n && i < 4u; i++)
        studio_meters[i] = v[i];
}

int mod_emit_event(uint32_t kind, const uint32_t *a, uint32_t n)
{
    (void)kind; (void)a; (void)n;
    return 0;
}

int engine_report(uint32_t id, const uint32_t *payload, uint32_t n)
{
    (void)id; (void)payload; (void)n;
    return 1;
}

static void transport_advance(uint32_t nsamp)
{
    int32_t mbpm = (int32_t)(g_tp.bpm * 1000.0f + 0.5f);
    uint32_t rem;
    if (mbpm < 1000)
        mbpm = 1000;
    else if (mbpm > 1000000)
        mbpm = 1000000;
    g_tp.mbpm = (uint32_t)mbpm;
    g_tp.inc = (float)mbpm * (1.0f / (float)TP_UNITS_PER_STEP);
    rem = g_tp.rem + ((uint32_t)mbpm * nsamp);
    if (rem >= TP_UNITS_PER_STEP) {
        rem -= TP_UNITS_PER_STEP;
        g_tp.step++;
    }
    g_tp.rem = rem;
    g_tp.frac = (float)(int32_t)rem * (1.0f / (float)TP_UNITS_PER_STEP);
}

float transport_phase(float period_steps)
{
    uint32_t s = g_tp.step;
    float q = (float)s * (1.0f / 48.0f);
    uint32_t rem = s - 48u * (uint32_t)(int)q;
    float x;
    while (rem >= 48u)
        rem -= 48u;
    x = ((float)rem + g_tp.frac) / period_steps;
    return x - (float)(int)x;
}

/* ---- Per-instance layout inside I0 (HX Stomp DM block) ----
 *   DM(5..12, I0)  knobs written by HX Stomp generic store (up to 8)
 *   DM(19, I0)     sdr_base (saved while incrementally zeroing SDRAM)
 *   DM(20, I0)     magic (0x53545530 = zeroing SDRAM, 0x53545531 = initialized)
 *   DM(21, I0)     phase (0 or 1 for 2x16 buffering)
 *   DM(22, I0)     sdr_ptr
 *   DM(23, I0)     sdr_end
 *   DM(24..31, I0) last_knobs[8]
 *   DM(32..63, I0) in_buf[32]
 *   DM(64..95, I0) out_buf_l[32]
 *   DM(96..127,I0) out_buf_r[32]
 *   DM(146.., I0)  module state_int (0x92, even-aligned)
 */
#define STUDIO_MAGIC_ZERO     0x53545530u
#define STUDIO_MAGIC          0x53545531u
#define STUDIO_SDR_ZERO_CHUNK 32768u
#define OFF_KNOB0             5u
#define OFF_SDR_BASE          19u
#define OFF_MAGIC             20u
#define OFF_PHASE             21u
#define OFF_SDR_PTR           22u
#define OFF_SDR_END           23u
#define OFF_LAST_KNOBS        24u
#define OFF_IN_BUF            32u
#define OFF_OUT_L             64u
#define OFF_OUT_R             96u
#define OFF_STATE             0x92u

/* Decode an HX Stomp knob word (DM(5+k, I0)) and clamp to the module's [min, max].
 * HX Stomp stores type 1 (bool) and type 2 (int/list) knobs as signed 32-bit integers
 * (raw < 0x00800000 for non-negative, raw >= 0xFF800000 for negative) and type 3
 * (float) knobs as IEEE-754 float32. */
static float decode_knob(uint32_t raw, const blk_param *p)
{
    float v;
    if ((p->flags & PF_INT) && (raw < 0x00800000u || raw >= 0xFF800000u)) {
        v = (float)(int32_t)raw;
    } else {
        v = hf(raw);
    }
    if (v < p->min) v = p->min;
    if (v > p->max) v = p->max;
    return v;
}

static void write_guarded(float *dst, const float *src_l, const float *src_r)
{
    uint32_t i;
    for (i = 0; i < 16u; i++) {
        fu32 u;
        float x = src_l[i];
        u.f = x;
        if (((u.u >> 23) & 0xFFu) == 0xFFu) {
            x = 0.0f;
        } else if (src_r) {
            float r = src_r[i];
            u.f = r;
            if (((u.u >> 23) & 0xFFu) == 0xFFu) {
                x = 0.0f;
            } else {
                x = 0.5f * (x + r);
            }
        }
        if (x > STUDIO_CLAMP) {
            x = STUDIO_CLAMP;
        } else if (x < -STUDIO_CLAMP) {
            x = -STUDIO_CLAMP;
        }
        dst[i] = x;
    }
}

static void copy16(float *dst, const float *src)
{
    uint32_t i;
    for (i = 0; i < 16u; i++)
        dst[i] = src[i];
}

void studio_dispatch(uint32_t *inst, const float *in16, float *out16, uint32_t *entry_i3)
{
    const blk_class *cls = studio_mod_class;
    uint32_t *state;
    float *in_buf;
    float *out_l;
    float *out_r;
    uint32_t n_params;
    uint32_t n_knobs;
    uint32_t k;

    if (!cls) {
        mem_zero(out16, 16u);
        return;
    }

    state = inst + OFF_STATE;
    in_buf = (float *)(inst + OFF_IN_BUF);
    out_l = (float *)(inst + OFF_OUT_L);
    out_r = (float *)(inst + OFF_OUT_R);
    n_params = cls->n_params;
    n_knobs = n_params < STUDIO_MAX_KNOBS ? n_params : STUDIO_MAX_KNOBS;

    /* One-time per-instance initialisation (with bounded incremental SDRAM zeroing). */
    if (inst[OFF_MAGIC] != STUDIO_MAGIC) {
        uint32_t sdr_base = 0u, sdr_end = 0u, avail = 0u, need = 0u, rem = 0u;
        if (entry_i3) {
            uint32_t *desc = (uint32_t *)entry_i3[2];
            if (desc) {
                sdr_base = (desc[6] + 1u) & ~1u;
                sdr_end = desc[7];
                if (sdr_end < sdr_base)
                    sdr_end = sdr_base;
            }
        }
        if (inst[OFF_MAGIC] != STUDIO_MAGIC_ZERO) {
            avail = sdr_end - sdr_base;
            need = studio_mod_sdram_words < avail ? studio_mod_sdram_words : avail;
            inst[OFF_SDR_BASE] = sdr_base;
            inst[OFF_SDR_PTR] = sdr_base;
            inst[OFF_SDR_END] = sdr_base + need;
            mem_zero(state, cls->state_size);
            mem_zero(in_buf, 32u);
            mem_zero(out_l, 32u);
            mem_zero(out_r, 32u);
            inst[OFF_PHASE] = 0u;
            inst[OFF_MAGIC] = STUDIO_MAGIC_ZERO;
        }
        rem = inst[OFF_SDR_END] - inst[OFF_SDR_PTR];
        if (rem > STUDIO_SDR_ZERO_CHUNK) {
            mem_zero((void *)inst[OFF_SDR_PTR], STUDIO_SDR_ZERO_CHUNK);
            inst[OFF_SDR_PTR] += STUDIO_SDR_ZERO_CHUNK;
            mem_zero(out16, 16u);
            return;
        }
        if (rem > 0u) {
            mem_zero((void *)inst[OFF_SDR_PTR], rem);
            inst[OFF_SDR_PTR] += rem;
        }
        cur_sdr_ptr = inst[OFF_SDR_BASE];
        cur_sdr_end = sdr_end;
        cur_sdr_zeroed_end = inst[OFF_SDR_END];

        if (!cls->init(state)) {
            cur_sdr_zeroed_end = 0u;
            mem_zero(out16, 16u);
            return;
        }
        cur_sdr_zeroed_end = 0u;
        inst[OFF_SDR_PTR] = cur_sdr_ptr;
        inst[OFF_SDR_END] = cur_sdr_end;

        if (cls->idle) {
            uint32_t guard = 256u;
            while (guard-- && cls->idle(state)) {
            }
        }

        for (k = 0; k < n_params; k++) {
            const blk_param *p = &cls->params[k];
            float v = (p->flags & PF_TEMPO) ? g_tp.bpm : p->def;
            if (k < n_knobs) {
                uint32_t raw = inst[OFF_KNOB0 + k];
                inst[OFF_LAST_KNOBS + k] = raw;
                if (!(p->flags & PF_TEMPO) || raw != 0u) {
                    v = decode_knob(raw, p);
                    if (p->flags & PF_TEMPO)
                        g_tp.bpm = v;
                }
            }
            cls->param(state, k, v);
        }
        inst[OFF_MAGIC] = STUDIO_MAGIC;
    } else {
        /* Propagate changed knobs (including tempo knobs, updating g_tp.bpm). */
        for (k = 0; k < n_knobs; k++) {
            const blk_param *p = &cls->params[k];
            uint32_t raw = inst[OFF_KNOB0 + k];
            if (raw != inst[OFF_LAST_KNOBS + k]) {
                float v = decode_knob(raw, p);
                inst[OFF_LAST_KNOBS + k] = raw;
                if (p->flags & PF_TEMPO)
                    g_tp.bpm = v;
                cls->param(state, k, v);
            }
        }
    }

#if STUDIO_BLOCK == 16u
    {
        float *in_ptrs[2];
        float *out_ptrs[2];
        copy16(in_buf, in16);
        in_ptrs[0] = in_buf;
        in_ptrs[1] = in_buf;
        out_ptrs[0] = out_l;
        out_ptrs[1] = out_r;
        cls->process(state, in_ptrs, out_ptrs, 16u);
        transport_advance(16u);
        write_guarded(out16, out_l, cls->n_out >= 2u ? out_r : (const float *)0);
    }
#else
    if (inst[OFF_PHASE] == 0u) {
        copy16(in_buf, in16);
        write_guarded(out16, out_l + 16u, cls->n_out >= 2u ? (out_r + 16u) : (const float *)0);
        inst[OFF_PHASE] = 1u;
    } else {
        float *in_ptrs[2];
        float *out_ptrs[2];
        copy16(in_buf + 16u, in16);
        in_ptrs[0] = in_buf;
        in_ptrs[1] = in_buf;
        out_ptrs[0] = out_l;
        out_ptrs[1] = out_r;
        cls->process(state, in_ptrs, out_ptrs, 32u);
        transport_advance(32u);
        write_guarded(out16, out_l, cls->n_out >= 2u ? out_r : (const float *)0);
        inst[OFF_PHASE] = 0u;
    }
#endif
}
