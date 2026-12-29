/* ENGMODEL-OWNER-UNIT: FU-SND-STUDIO */
/* SPDX-License-Identifier: GPL-3.0-or-later
 * The unit's voices (crates/soundc/c/voices.h) for test/alloc.test.ts: reads one event a line,
 *   n NOTE VELOCITY LEGATO | f NOTE LEGATO | s ON | a | b PEAK
 * where b is a block in which each voice that is awake has that peak, and prints after each block
 * the gate, note frequency and gain of every voice, and whether it sleeps. */
#include "block.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#ifndef HX_NV
#define HX_NV 6u
#endif

#define HX_COLD __attribute__((cold))
#define RESTRICT __restrict__
/* (what soundc writes for the controls freq and gain) */
#define HX_PITCH(note) hx_freq(note)
#define HX_LEVEL(v)    (v)
#include "../../../open-sharc-sounds/crates/soundc/c/voices.h"

typedef struct {
    float freq, gain, gate;
} controls;

/* TRLC-LINKS: REQ-SND-709 */
static void block(hx_alloc *a, controls *c, float peak)
{
    uint32_t k;
    for (k = 0; k < HX_NV; k++) {
        (void)hx_step(&a->m[k], &c[k].freq, &c[k].gain, &c[k].gate);
        if (!a->m[k].asleep)
            hx_listen(&a->m[k], c[k].gate, peak);
        printf("%.0f %.2f %.2f %u ", (double)c[k].gate, (double)c[k].freq, (double)c[k].gain, a->m[k].asleep);
    }
    printf("\n");
}

/* TRLC-LINKS: REQ-SND-709 */
static void event(hx_alloc *a, controls *c, const char *line)
{
    char *at;
    float x = strtof(line + 1, &at), y = strtof(at, &at);
    if (line[0] == 'n')
        hx_note_on(a, (uint32_t)x, y, strtof(at, &at) != 0.0f);
    if (line[0] == 'f')
        hx_note_off(a, (uint32_t)x, y != 0.0f);
    if (line[0] == 's')
        hx_pedal(a, x != 0.0f);
    if (line[0] == 'a')
        hx_all_off(a);
    if (line[0] == 'b')
        block(a, c, x);
}

/* TRLC-LINKS: REQ-SND-709 */
int main(void)
{
    static hx_alloc a;
    static controls c[HX_NV];
    char line[80];
    uint32_t k;
    for (k = 0; k < HX_NV; k++)
        a.m[k].asleep = 1u;
    while (fgets(line, sizeof line, stdin))
        event(&a, c, line);
    return 0;
}
