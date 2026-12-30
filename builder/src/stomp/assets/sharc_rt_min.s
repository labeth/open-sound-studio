// SPDX-License-Identifier: MIT
// Shared callee-save/restore helpers for sharc-cc -Os / cold functions (open-sharc-toolchain
// docs/abi.md "Shared save and restore", from libsharc-rt/src/rt.c).
// Kept separate from monolithic rt.c so linking with -nostdlib -lm does not pull ~5,800
// instructions of unused 64-bit/soft-float helpers into Block 3.

    .section .text;

    .global __sharc_save_r10, __sharc_save_r9, __sharc_save_r8, __sharc_save_r7;
    .global __sharc_save_r6, __sharc_save_r5, __sharc_save_r4, __sharc_save_r3;
    .global __sharc_save_r2, __sharc_save_r1;
    .type __sharc_save_r10, @function;
__sharc_save_r10:
    DM(-11, I6) = R15;
__sharc_save_r9:
    DM(-10, I6) = R14;
__sharc_save_r8:
    DM(-9, I6) = R13;
__sharc_save_r7:
    DM(-8, I6) = R11;
__sharc_save_r6:
    DM(-7, I6) = R10;
__sharc_save_r5:
    DM(-6, I6) = R9;
__sharc_save_r4:
    DM(-5, I6) = R7;
__sharc_save_r3:
    DM(-4, I6) = R6;
__sharc_save_r2:
    DM(-3, I6) = R5;
__sharc_save_r1:
    RTS (DB);
    DM(-2, I6) = R3;
    NOP;

    .global __sharc_restore_r10, __sharc_restore_r9, __sharc_restore_r8;
    .global __sharc_restore_r7, __sharc_restore_r6, __sharc_restore_r5;
    .global __sharc_restore_r4, __sharc_restore_r3, __sharc_restore_r2;
    .global __sharc_restore_r1;
    .type __sharc_restore_r10, @function;
__sharc_restore_r10:
    R15 = DM(-11, I6);
__sharc_restore_r9:
    R14 = DM(-10, I6);
__sharc_restore_r8:
    R13 = DM(-9, I6);
__sharc_restore_r7:
    R11 = DM(-8, I6);
__sharc_restore_r6:
    R10 = DM(-7, I6);
__sharc_restore_r5:
    R9 = DM(-6, I6);
__sharc_restore_r4:
    R7 = DM(-5, I6);
__sharc_restore_r3:
    R6 = DM(-4, I6);
__sharc_restore_r2:
    R5 = DM(-3, I6);
__sharc_restore_r1:
    I12 = DM(-1, I6);
    JUMP (M14, I12) (DB);
    R3 = DM(-2, I6);
    RFRAME;

    .global __sharc_restore_r0;
    .type __sharc_restore_r0, @function;
__sharc_restore_r0:
    I12 = DM(-1, I6);
    JUMP (M14, I12) (DB);
    NOP;
    RFRAME;

    .global __sharc_save_i11, __sharc_save_i10, __sharc_save_i9, __sharc_save_i8;
    .global __sharc_save_i7, __sharc_save_i6, __sharc_save_i5, __sharc_save_i4;
    .global __sharc_save_i3, __sharc_save_i2, __sharc_save_i1;
    .type __sharc_save_i11, @function;
__sharc_save_i11:
    DM(-10, I4) = I15;
__sharc_save_i10:
    DM(-9, I4) = I14;
__sharc_save_i9:
    DM(-8, I4) = I11;
__sharc_save_i8:
    DM(-7, I4) = I10;
__sharc_save_i7:
    DM(-6, I4) = I9;
__sharc_save_i6:
    DM(-5, I4) = I8;
__sharc_save_i5:
    R2 = I5;
    DM(-4, I4) = R2;
__sharc_save_i4:
    R2 = I3;
    DM(-3, I4) = R2;
__sharc_save_i3:
    R2 = I2;
    DM(-2, I4) = R2;
__sharc_save_i2:
    R2 = I1;
    DM(-1, I4) = R2;
__sharc_save_i1:
    R2 = I0;
    RTS (DB);
    DM(0, I4) = R2;
    NOP;

    .global __sharc_restore_i11, __sharc_restore_i10, __sharc_restore_i9;
    .global __sharc_restore_i8, __sharc_restore_i7, __sharc_restore_i6;
    .global __sharc_restore_i5, __sharc_restore_i4, __sharc_restore_i3;
    .global __sharc_restore_i2, __sharc_restore_i1;
    .type __sharc_restore_i11, @function;
__sharc_restore_i11:
    I15 = DM(-10, I4);
__sharc_restore_i10:
    I14 = DM(-9, I4);
__sharc_restore_i9:
    I11 = DM(-8, I4);
__sharc_restore_i8:
    I10 = DM(-7, I4);
__sharc_restore_i7:
    I9 = DM(-6, I4);
__sharc_restore_i6:
    I8 = DM(-5, I4);
__sharc_restore_i5:
    R2 = DM(-4, I4);
    I5 = R2;
__sharc_restore_i4:
    R2 = DM(-3, I4);
    I3 = R2;
__sharc_restore_i3:
    R2 = DM(-2, I4);
    I2 = R2;
__sharc_restore_i2:
    R2 = DM(-1, I4);
    I1 = R2;
__sharc_restore_i1:
    R2 = DM(0, I4);
    RTS (DB);
    I0 = R2;
    NOP;
