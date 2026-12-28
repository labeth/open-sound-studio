/* ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
 * SPDX-License-Identifier: GPL-3.0-or-later
 * One drum in C: the last note sets what is heard, and the control Room is added. Its pad is no control.
 *
 * declare name "Kick";
 * declare author "Test";
 * declare license "GPL-3.0-or-later";
 * declare version "1.0.0";
 * declare helix_class "drums";
 * declare helix_module "org.test.kick";
 * declare events "note_on";
 */
#include "block.h"

typedef struct {
    float hit, room;
} kick;
static const blk_param params[] = {{0.0f, 1.0f, 0.25f, 0u}};

/* TRLC-LINKS: REQ-SND-710 */
static int init(void *state)
{
    (void)state;
    return 1;
}
/* TRLC-LINKS: REQ-SND-710 */
static void param(void *state, uint32_t i, float v)
{
    (void)i;
    ((kick *)state)->room = v;
}
/* TRLC-LINKS: REQ-SND-710 */
static void event(void *state, uint32_t kind, const uint32_t *a, uint32_t n)
{
    (void)n;
    if (kind == EV_NOTE_ON && a[0] == 36u) ((kick *)state)->hit = u2f(a[1]);
}
/* TRLC-LINKS: REQ-SND-710 */
static void process(void *state, float *const *in, float *const *out, uint32_t n)
{
    const kick *k = state;
    (void)in;
    for (uint32_t i = 0; i < n; i++) out[0][i] = k->hit + k->room;
}
const blk_class module_class = {0u, 0u, 1u, 1u, params, sizeof(kick), init, param, process, event, 0, 0};
