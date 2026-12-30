/* SPDX-License-Identifier: MIT
 * Minimal __sharc_fdiv / __sharc_fdiv_special split out of open-sharc-toolchain's
 * libsharc-rt/src/rt.c so libm members (e.g. tanf, powf) can link without pulling
 * the monolithic ~5,800-instruction rt.o into Block 3.
 */
typedef unsigned int u32;
typedef union { float f; u32 u; } fbits;
#define F_NAN 0xFFFFFFFFu

float _sharc_fdiv_special(float a, float b)
{
    fbits x, y, r;
    u32 sign, ma, mb;
    int ea, eb;
    x.f = a;
    y.f = b;
    sign = (x.u ^ y.u) & 0x80000000u;
    ea = (int)((x.u >> 23) & 0xFFu);
    eb = (int)((y.u >> 23) & 0xFFu);
    ma = x.u & 0x7FFFFFu;
    mb = y.u & 0x7FFFFFu;
    if ((ea == 255 && ma) || (eb == 255 && mb) || (ea == 255 && eb == 255)
        || (ea == 0 && eb == 0))
        r.u = F_NAN;
    else if (ea == 255 || eb == 0)
        r.u = sign | 0x7F800000u;
    else
        r.u = sign;
    return r.f;
}

asm(
"    .global __sharc_fdiv;\n"
"    .type __sharc_fdiv, @function;\n"
"__sharc_fdiv:\n"
"    R2 = FEXT R4 BY 23:8;\n"
"    R0 = FEXT R8 BY 23:8;\n"
"    R1 = 0xFD;\n"
"    R12 = R2 - 1;\n"
"    COMPU(R12, R1);\n"
"    IF GT JUMP __sharc_fdiv_special;\n"
"    R12 = R0 - 1;\n"
"    COMPU(R12, R1);\n"
"    IF GT JUMP __sharc_fdiv_special;\n"
"    R2 = R2 - R0, DM(I7, M7) = R3;\n"
"    R3 = R4 XOR R8, DM(I7, M7) = R5;\n"
"    I12 = DM(-1, I6);\n"
"    R1 = FEXT R4 BY 0:23;\n"
"    R1 = BSET R1 BY 23;\n"
"    R5 = FEXT R8 BY 0:23;\n"
"    R5 = BSET R5 BY 23;\n"
"    R0 = R2 - 1;\n"
"    COMPU(R1, R5);\n"
"    IF LT R1 = R1 + R1, R2 = R0;\n"
"    R12 = 0x3F800000;\n"
"    R12 = R12 OR FDEP R8 BY 0:23;\n"
"    F4 = FLOAT R1;\n"
"    R8 = 0x40000000;\n"
"    F0 = RECIPS F12;\n"
"    F12 = F0 * F12;\n"
"    F4 = F0 * F4, F0 = F8 - F12;\n"
"    F12 = F0 * F12;\n"
"    F4 = F0 * F4, F0 = F8 - F12;\n"
"    F4 = F0 * F4;\n"
"    R0 = FIX F4;\n"
"    R4 = LSHIFT R1 BY 23;\n"
"    R12 = R0 * R5 (SSI);\n"
"    R4 = R4 - R12;\n"
"    R4 = PASS R4;\n"
"    IF LT JUMP .L__sharc_fdiv_lo;\n"
"    COMP(R4, R5);\n"
"    IF GE JUMP .L__sharc_fdiv_hi;\n"
".L__sharc_fdiv_round:\n"
"    R12 = FEXT R0 BY 0:1;\n"
"    R4 = R4 + R4;\n"
"    R4 = R4 - R5;\n"
"    R4 = R4 + R12;\n"
"    IF GT R0 = R0 + 1;\n"
"    R12 = 0x17;\n"
"    R2 = R2 - R12;\n"
"    R3 = PASS R3;\n"
"    IF LT R0 = -R0;\n"
"    F0 = FLOAT R0 BY R2;\n"
"    R3 = DM(-2, I6);\n"
"    JUMP (M14, I12) (DB);\n"
"    R5 = DM(-3, I6);\n"
"    RFRAME;\n"
".L__sharc_fdiv_lo:\n"
"    R0 = R0 - 1;\n"
"    R4 = R4 + R5;\n"
"    IF LT JUMP .L__sharc_fdiv_lo;\n"
"    JUMP .L__sharc_fdiv_round;\n"
".L__sharc_fdiv_hi:\n"
"    R0 = R0 + 1;\n"
"    R4 = R4 - R5;\n"
"    COMP(R4, R5);\n"
"    IF GE JUMP .L__sharc_fdiv_hi;\n"
"    JUMP .L__sharc_fdiv_round;\n"
"    .size __sharc_fdiv, . - __sharc_fdiv;\n"
);
