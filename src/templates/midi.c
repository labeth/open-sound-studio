/* ENGMODEL-OWNER-UNIT: FU-SND-STUDIO */
/* declare name "New Guitar to MIDI";
 * declare author "";
 * declare license "GPL-3.0-or-later";
 * declare version "1.0.0";
 * declare description "Plays the note of a string, one at a time.";
 * declare helix_class "midi";
 * declare tags "guitar to midi,pitch";
 * declare events "all_off";
 * declare emits "note_on, note_off"; */
#include "block.h"

/* The controls, in the order of the panel. */
enum { SENS, OCTAVE, THRU, COUNT };
static const blk_param params[COUNT] = {
    { 0.0f, 1.0f, 0.5f, 0u },
    { -2.0f, 2.0f, 0.0f, PF_INT },
    { 0.0f, 1.0f, 0.0f, PF_SMOOTH },
};

typedef struct {
    float p[COUNT];
    float low, lower;  /* the input without its overtones */
    float peak;        /* its level, falling slowly */
    float age;         /* samples since the wave last came up through zero */
    float period;      /* the one before */
    uint32_t below;    /* the wave has been well below zero since */
    uint32_t note;     /* the note that sounds, plus one */
} state;

/* TRLC-LINKS: REQ-SND-703 */
static void send(uint32_t kind, uint32_t note, float velocity)
{
    uint32_t a[2];
    a[0] = note;
    a[1] = f2u(velocity);
    (void)mod_emit_event(kind, a, kind == EV_NOTE_ON ? 2u : 1u);
}

/* TRLC-LINKS: REQ-SND-703 */
static void stop_note(state *s)
{
    if (s->note != 0u) send(EV_NOTE_OFF, s->note - 1u, 0.0f);
    s->note = 0u;
}

/* The nearest key to a period in samples: up from the lowest E of a bass in semitones. */
/* TRLC-LINKS: REQ-SND-703 */
static uint32_t key_of(float period)
{
    float edge = DSP_FS_F / 41.2f * 0.97153f;  /* half a semitone above it */
    uint32_t key = 28u;
    while (period < edge && key < 100u) {
        edge *= 0.943874f;
        key++;
    }
    return key;
}

/* The level below which no note plays. */
/* TRLC-LINKS: REQ-SND-703 */
static float softest(const state *s)
{
    return 0.02f * (1.05f - s->p[SENS]);
}

/* One whole wave has passed. Two alike make a note. */
/* TRLC-LINKS: REQ-SND-703 */
static void wave(state *s, float period)
{
    float change = period - s->period;
    float near = 0.03f * period;
    uint32_t note = key_of(period) + 12u * (uint32_t)((int)s->p[OCTAVE] + 2) - 24u;
    s->period = period;
    if (change > near || change < -near) return;
    if (note + 1u == s->note || s->peak < softest(s)) return;
    stop_note(s);
    send(EV_NOTE_ON, note, s->peak < 0.25f ? 0.2f + 3.2f * s->peak : 1.0f);
    s->note = note + 1u;
}

/* TRLC-LINKS: REQ-SND-703 */
static void follow(state *s, float x)
{
    s->low += 0.06f * (x - s->low);
    s->lower += 0.06f * (s->low - s->lower);
    s->peak = s->lower > s->peak ? s->lower : s->peak * 0.9999f;
    s->age += 1.0f;
    if (s->lower < -0.3f * s->peak) s->below = 1u;
    if (s->below != 0u && s->lower > 0.0f) {
        s->below = 0u;
        if (s->age < 1300.0f) wave(s, s->age);
        s->age = 0.0f;
    }
}

/* TRLC-LINKS: REQ-SND-703 */
static void process(void *st, float *const *in, float *const *out, uint32_t n)
{
    state *s = (state *)st;
    uint32_t i;
    for (i = 0u; i < n; i++) {
        follow(s, in[0][i]);
        out[0][i] = in[0][i] * s->p[THRU];
    }
    if (s->peak < softest(s)) stop_note(s);
}

/* TRLC-LINKS: REQ-SND-703 */
static void param(void *st, uint32_t i, float v)
{
    ((state *)st)->p[i] = v;
}

/* TRLC-LINKS: REQ-SND-703 */
static int init(void *st)
{
    uint32_t i;
    for (i = 0u; i < COUNT; i++) param(st, i, params[i].def);
    return 1;
}

/* TRLC-LINKS: REQ-SND-703 */
static void event(void *st, uint32_t kind, const uint32_t *a, uint32_t n)
{
    (void)a;
    (void)n;
    if (kind == EV_ALL_OFF) stop_note((state *)st);
}

const blk_class module_class = {
    0u, 1u, 1u, COUNT, params, sizeof(state), init, param, process, event, 0, 0
};
