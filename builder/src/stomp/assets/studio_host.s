// SPDX-License-Identifier: GPL-3.0-or-later
// studio_host.s - HX Stomp primitive entry shim for Sound Studio (.ohx) modules.
//
// Primitive calling convention (HX Stomp 3.80, hxtra docs/research/sharc/registry.md):
//   I0 = instance DM block (knobs at DM(5+k, I0); DM(0..0x90, I0) zeroed on create;
//        DM(0x92..dm_words-1, I0) per-instance state)
//   I1 = 16-sample input float buffer
//   I2 = 16-sample output float buffer (may alias I1)
//   I3 = entry descriptor (DM(2, I3) -> instance descriptor; DM(6, inst) = SDRAM base,
//        DM(7, inst) = SDRAM end)
//   Return: RTS (LR);
//
// Preserves every architectural register and MODE1 across the call, establishes the
// sharc-cc ABI machine state (CBUFEN|RND32, SISD, primary register files, all L=0,
// M5/6/7/13/14/15 constants, private stack), calls _studio_dispatch(I0, I1, I2, I3),
// then restores every register and MODE1 before RTS (LR).

    .section .bss;
    .align 2;
    .global _studio_save;
_studio_save:
    // +0: MODE1 (+1 pad for SIMD non-paired store)
    // +2..+17:  R0..R15
    // +18..+33: S0..S15
    // +34..+49: B0..B15
    // +50..+65: I0..I15
    // +66..+81: M0..M15
    // +82..+97: L0..L15
    // +98..+103: MR0F, MR1F, MR2F, MR0B, MR1B, MR2B
    // +104..+105: PX1, PX2
    // +106..+109: USTAT1..USTAT4
    // +110..+113: STKYX, STKYY, ASTATX, ASTATY
    .space 114;

    .align 2;
    .global _studio_stack;
_studio_stack:
    .space 256;
    .global _studio_stack_top;
_studio_stack_top:
    .space 4;

    .section .text;
    .global _studio_entry;
    .type _studio_entry, @function;
_studio_entry:
    .abi_exempt all, "studio_host: primitive ABI boundary save/setup/restore";
    // Save caller MODE1 first (+1 is pad in case caller entered with PEYEN=1).
    DM(_studio_save + 0) = MODE1;
    // Clear BDCST1(23), BDCST9(22), PEYEN(21), TRUNC(15), ALUSAT(13),
    // SRRFL(10), SRRFH(7), SRD2L(6), SRD2H(5), SRD1L(4), SRD1H(3), SRCU(2),
    // BR0(1), BR8(0). Set CBUFEN(24) and RND32(16).
    BIT CLR MODE1 0x00E0A4FF;
    BIT SET MODE1 0x01010000;
    NOP;

    // Save status/flags before any compute touches them.
    DM(_studio_save + 112) = ASTATX;
    DM(_studio_save + 113) = ASTATY;
    DM(_studio_save + 110) = STKYX;
    DM(_studio_save + 111) = STKYY;

    // Save primary data registers R0..R15.
    DM(_studio_save + 2)  = R0;
    DM(_studio_save + 3)  = R1;
    DM(_studio_save + 4)  = R2;
    DM(_studio_save + 5)  = R3;
    DM(_studio_save + 6)  = R4;
    DM(_studio_save + 7)  = R5;
    DM(_studio_save + 8)  = R6;
    DM(_studio_save + 9)  = R7;
    DM(_studio_save + 10) = R8;
    DM(_studio_save + 11) = R9;
    DM(_studio_save + 12) = R10;
    DM(_studio_save + 13) = R11;
    DM(_studio_save + 14) = R12;
    DM(_studio_save + 15) = R13;
    DM(_studio_save + 16) = R14;
    DM(_studio_save + 17) = R15;

    // Save PEy data registers S0..S15.
    DM(_studio_save + 18) = S0;
    DM(_studio_save + 19) = S1;
    DM(_studio_save + 20) = S2;
    DM(_studio_save + 21) = S3;
    DM(_studio_save + 22) = S4;
    DM(_studio_save + 23) = S5;
    DM(_studio_save + 24) = S6;
    DM(_studio_save + 25) = S7;
    DM(_studio_save + 26) = S8;
    DM(_studio_save + 27) = S9;
    DM(_studio_save + 28) = S10;
    DM(_studio_save + 29) = S11;
    DM(_studio_save + 30) = S12;
    DM(_studio_save + 31) = S13;
    DM(_studio_save + 32) = S14;
    DM(_studio_save + 33) = S15;

    // Save B0..B15 and I0..I15 (direct absolute addressing: unaffected by L regs).
    DM(_studio_save + 34) = B0;
    DM(_studio_save + 35) = B1;
    DM(_studio_save + 36) = B2;
    DM(_studio_save + 37) = B3;
    DM(_studio_save + 38) = B4;
    DM(_studio_save + 39) = B5;
    DM(_studio_save + 40) = B6;
    DM(_studio_save + 41) = B7;
    DM(_studio_save + 42) = B8;
    DM(_studio_save + 43) = B9;
    DM(_studio_save + 44) = B10;
    DM(_studio_save + 45) = B11;
    DM(_studio_save + 46) = B12;
    DM(_studio_save + 47) = B13;
    DM(_studio_save + 48) = B14;
    DM(_studio_save + 49) = B15;

    DM(_studio_save + 50) = I0;
    DM(_studio_save + 51) = I1;
    DM(_studio_save + 52) = I2;
    DM(_studio_save + 53) = I3;
    DM(_studio_save + 54) = I4;
    DM(_studio_save + 55) = I5;
    DM(_studio_save + 56) = I6;
    DM(_studio_save + 57) = I7;
    DM(_studio_save + 58) = I8;
    DM(_studio_save + 59) = I9;
    DM(_studio_save + 60) = I10;
    DM(_studio_save + 61) = I11;
    DM(_studio_save + 62) = I12;
    DM(_studio_save + 63) = I13;
    DM(_studio_save + 64) = I14;
    DM(_studio_save + 65) = I15;

    // Save M0..M15 and L0..L15.
    DM(_studio_save + 66) = M0;
    DM(_studio_save + 67) = M1;
    DM(_studio_save + 68) = M2;
    DM(_studio_save + 69) = M3;
    DM(_studio_save + 70) = M4;
    DM(_studio_save + 71) = M5;
    DM(_studio_save + 72) = M6;
    DM(_studio_save + 73) = M7;
    DM(_studio_save + 74) = M8;
    DM(_studio_save + 75) = M9;
    DM(_studio_save + 76) = M10;
    DM(_studio_save + 77) = M11;
    DM(_studio_save + 78) = M12;
    DM(_studio_save + 79) = M13;
    DM(_studio_save + 80) = M14;
    DM(_studio_save + 81) = M15;

    DM(_studio_save + 82) = L0;
    DM(_studio_save + 83) = L1;
    DM(_studio_save + 84) = L2;
    DM(_studio_save + 85) = L3;
    DM(_studio_save + 86) = L4;
    DM(_studio_save + 87) = L5;
    DM(_studio_save + 88) = L6;
    DM(_studio_save + 89) = L7;
    DM(_studio_save + 90) = L8;
    DM(_studio_save + 91) = L9;
    DM(_studio_save + 92) = L10;
    DM(_studio_save + 93) = L11;
    DM(_studio_save + 94) = L12;
    DM(_studio_save + 95) = L13;
    DM(_studio_save + 96) = L14;
    DM(_studio_save + 97) = L15;

    // Save multiplier accumulators (MRF, MRB), PX, USTAT1..4.
    R0 = MR0F; DM(_studio_save + 98)  = R0;
    R0 = MR1F; DM(_studio_save + 99)  = R0;
    R0 = MR2F; DM(_studio_save + 100) = R0;
    R0 = MR0B; DM(_studio_save + 101) = R0;
    R0 = MR1B; DM(_studio_save + 102) = R0;
    R0 = MR2B; DM(_studio_save + 103) = R0;
    DM(_studio_save + 104) = PX1;
    DM(_studio_save + 105) = PX2;
    DM(_studio_save + 106) = USTAT1;
    DM(_studio_save + 107) = USTAT2;
    DM(_studio_save + 108) = USTAT3;
    DM(_studio_save + 109) = USTAT4;

    // Establish sharc-cc ABI state: all L=0, M constants, private stack.
    L0 = 0; L1 = 0; L2 = 0; L3 = 0;
    L4 = 0; L5 = 0; L6 = 0; L7 = 0;
    L8 = 0; L9 = 0; L10 = 0; L11 = 0;
    L12 = 0; L13 = 0; L14 = 0; L15 = 0;
    M5 = 0; M6 = 1; M7 = -1;
    M13 = 0; M14 = 1; M15 = -1;

    I7 = _studio_stack_top;
    I6 = I7;

    // Call _studio_dispatch(I0, I1, I2, I3): R4=I0, R8=I1, R12=I2, stack arg 0 = I3.
    R4  = DM(_studio_save + 50);
    R8  = DM(_studio_save + 51);
    R12 = DM(_studio_save + 52);
    R0  = DM(_studio_save + 53);
    DM(1, I7) = R0;
    CJUMP _studio_dispatch (DB);
    DM(I7, M7) = R2;
    DM(I7, M7) = PC;

    // Restore multiplier accumulators (MR2 after MR1 due to sign extension on MR1 write).
    R0 = DM(_studio_save + 98);  MR0F = R0;
    R0 = DM(_studio_save + 99);  MR1F = R0;
    R0 = DM(_studio_save + 100); MR2F = R0;
    R0 = DM(_studio_save + 101); MR0B = R0;
    R0 = DM(_studio_save + 102); MR1B = R0;
    R0 = DM(_studio_save + 103); MR2B = R0;

    // Restore PX and USTAT1..4.
    PX1    = DM(_studio_save + 104);
    PX2    = DM(_studio_save + 105);
    USTAT1 = DM(_studio_save + 106);
    USTAT2 = DM(_studio_save + 107);
    USTAT3 = DM(_studio_save + 108);
    USTAT4 = DM(_studio_save + 109);

    // Restore B0..B15 BEFORE I0..I15 (writing Bn overwrites In).
    B0  = DM(_studio_save + 34);
    B1  = DM(_studio_save + 35);
    B2  = DM(_studio_save + 36);
    B3  = DM(_studio_save + 37);
    B4  = DM(_studio_save + 38);
    B5  = DM(_studio_save + 39);
    B6  = DM(_studio_save + 40);
    B7  = DM(_studio_save + 41);
    B8  = DM(_studio_save + 42);
    B9  = DM(_studio_save + 43);
    B10 = DM(_studio_save + 44);
    B11 = DM(_studio_save + 45);
    B12 = DM(_studio_save + 46);
    B13 = DM(_studio_save + 47);
    B14 = DM(_studio_save + 48);
    B15 = DM(_studio_save + 49);

    I0  = DM(_studio_save + 50);
    I1  = DM(_studio_save + 51);
    I2  = DM(_studio_save + 52);
    I3  = DM(_studio_save + 53);
    I4  = DM(_studio_save + 54);
    I5  = DM(_studio_save + 55);
    I6  = DM(_studio_save + 56);
    I7  = DM(_studio_save + 57);
    I8  = DM(_studio_save + 58);
    I9  = DM(_studio_save + 59);
    I10 = DM(_studio_save + 60);
    I11 = DM(_studio_save + 61);
    I12 = DM(_studio_save + 62);
    I13 = DM(_studio_save + 63);
    I14 = DM(_studio_save + 64);
    I15 = DM(_studio_save + 65);

    M0  = DM(_studio_save + 66);
    M1  = DM(_studio_save + 67);
    M2  = DM(_studio_save + 68);
    M3  = DM(_studio_save + 69);
    M4  = DM(_studio_save + 70);
    M5  = DM(_studio_save + 71);
    M6  = DM(_studio_save + 72);
    M7  = DM(_studio_save + 73);
    M8  = DM(_studio_save + 74);
    M9  = DM(_studio_save + 75);
    M10 = DM(_studio_save + 76);
    M11 = DM(_studio_save + 77);
    M12 = DM(_studio_save + 78);
    M13 = DM(_studio_save + 79);
    M14 = DM(_studio_save + 80);
    M15 = DM(_studio_save + 81);

    L0  = DM(_studio_save + 82);
    L1  = DM(_studio_save + 83);
    L2  = DM(_studio_save + 84);
    L3  = DM(_studio_save + 85);
    L4  = DM(_studio_save + 86);
    L5  = DM(_studio_save + 87);
    L6  = DM(_studio_save + 88);
    L7  = DM(_studio_save + 89);
    L8  = DM(_studio_save + 90);
    L9  = DM(_studio_save + 91);
    L10 = DM(_studio_save + 92);
    L11 = DM(_studio_save + 93);
    L12 = DM(_studio_save + 94);
    L13 = DM(_studio_save + 95);
    L14 = DM(_studio_save + 96);
    L15 = DM(_studio_save + 97);

    // Restore S0..S15 and R0..R15.
    S0  = DM(_studio_save + 18);
    S1  = DM(_studio_save + 19);
    S2  = DM(_studio_save + 20);
    S3  = DM(_studio_save + 21);
    S4  = DM(_studio_save + 22);
    S5  = DM(_studio_save + 23);
    S6  = DM(_studio_save + 24);
    S7  = DM(_studio_save + 25);
    S8  = DM(_studio_save + 26);
    S9  = DM(_studio_save + 27);
    S10 = DM(_studio_save + 28);
    S11 = DM(_studio_save + 29);
    S12 = DM(_studio_save + 30);
    S13 = DM(_studio_save + 31);
    S14 = DM(_studio_save + 32);
    S15 = DM(_studio_save + 33);

    R0  = DM(_studio_save + 2);
    R1  = DM(_studio_save + 3);
    R2  = DM(_studio_save + 4);
    R3  = DM(_studio_save + 5);
    R4  = DM(_studio_save + 6);
    R5  = DM(_studio_save + 7);
    R6  = DM(_studio_save + 8);
    R7  = DM(_studio_save + 9);
    R8  = DM(_studio_save + 10);
    R9  = DM(_studio_save + 11);
    R10 = DM(_studio_save + 12);
    R11 = DM(_studio_save + 13);
    R12 = DM(_studio_save + 14);
    R13 = DM(_studio_save + 15);
    R14 = DM(_studio_save + 16);
    R15 = DM(_studio_save + 17);

    // Restore sticky/status registers and MODE1 last, with 1-cycle latency NOP.
    STKYX  = DM(_studio_save + 110);
    STKYY  = DM(_studio_save + 111);
    ASTATX = DM(_studio_save + 112);
    ASTATY = DM(_studio_save + 113);
    MODE1  = DM(_studio_save + 0);
    NOP;
    RTS (LR);
    .abi_exempt_end;
