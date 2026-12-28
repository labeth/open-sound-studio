/* SPDX-License-Identifier: GPL-3.0-or-later
 * ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
 * Plays the C template a decaying tone and silence on the host, and prints the notes it sends:
 * midi_host FREQUENCY */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include "../../src/templates/midi.c"

#define TONE 1500
#define BLOCKS 6000

/* TRLC-LINKS: REQ-SND-703 */
int mod_emit_event(uint32_t kind, const uint32_t *a, uint32_t n)
{
    (void)n;
    printf("%s %u\n", kind == EV_NOTE_ON ? "on" : "off", (unsigned)a[0]);
    return 1;
}

/* TRLC-LINKS: REQ-SND-703 */
int main(int argc, char **argv)
{
    double step = 2.0 * 3.14159265358979 * atof(argc > 1 ? argv[1] : "110") / DSP_FS;
    static state s;
    float x[DSP_BLOCK], y[DSP_BLOCK];
    float *in[1] = { x }, *out[1] = { y };
    int block, i;
    module_class.init(&s);
    for (block = 0; block < BLOCKS; block++) {
        for (i = 0; i < DSP_BLOCK; i++) {
            double t = (double)(block * DSP_BLOCK + i);
            double tone = sin(step * t) + 0.4 * sin(2.0 * step * t + 1.0);
            x[i] = block < TONE ? (float)(0.3 * tone * exp(-t / DSP_FS)) : 0.0f;
        }
        module_class.process(&s, in, out, DSP_BLOCK);
    }
    return 0;
}
