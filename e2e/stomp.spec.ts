// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Muted-browser Playwright tests for the one-click "Try on HX Stomp" RAM-run path.
// WebUSB is exercised against the named StompUsbStandIn (never touches physical USB).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { beginKind, open } from "./helpers.ts";
import { test } from "./trace.ts";

const STOCK_HXF = process.env.STOMP_E2E_STOCK_HXF ?? "";
const OUT_DIR = process.env.STOMP_E2E_OUT_DIR ?? "";

/** Injects a named StompUsbStandIn on window.__STUDIO_STOMP_USB__ inside the muted browser. */
async function injectStandIn(page: Page, checksMap: Record<string, number>): Promise<void> {
  await page.addInitScript((emmcMap: Record<string, number>) => {
    const LOCAL = 0x1001;
    const REMOTE = 0x03ef;
    const F_SYN = 0x01;
    const F_DATA = 0x04;
    const F_WIN = 0x08;
    const RB = {
      VERSION: 1,
      HOOK_BASE: 0x2900_0000,
      STAGE_BASE: 0x29e0_0000,
      DESC: 0x29ef_f000,
      FREE_END: 0x29f0_0000,
      REQ_INFO: 0x20,
      REQ_ADDR: 0x21,
      REQ_DATA: 0x22,
      REQ_LEN: 0x23,
      REQ_CRC: 0x24,
      REQ_EMMC_CRC: 0x25,
      REQ_GO: 0x26,
      GO_KEY: 0x60b0,
      CHUNK: 4096,
    };
    const CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb8_8320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
    const crc32 = (b: Uint8Array): number => {
      let c = 0xffff_ffff;
      for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffff_ffff) >>> 0;
    };
    const concat = (parts: Uint8Array[]): Uint8Array => {
      const n = parts.reduce((s, p) => s + p.length, 0);
      const out = new Uint8Array(n);
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    };
    const leWords = (list: number[]): Uint8Array => {
      const b = new Uint8Array(4 * list.length);
      const v = new DataView(b.buffer);
      list.forEach((w, i) => v.setUint32(4 * i, w >>> 0, true));
      return b;
    };
    const pad4 = (b: Uint8Array): Uint8Array => (b.length % 4 ? concat([b, new Uint8Array(4 - (b.length % 4))]) : b);
    const parseIn = (buf: Uint8Array) => {
      const out: { flags: number | null; data: Uint8Array }[] = [];
      let off = 0;
      const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      while (off + 8 <= buf.length) {
        const w0 = v.getUint32(off, true);
        const type = w0 >>> 28;
        const len = w0 & 0xffff;
        let p = off + 8;
        if (type === 2) p += 4;
        if (off + 8 + len - p >= 8) {
          const s0 = v.getUint32(p, true);
          out.push({ flags: s0 >>> 24, data: buf.slice(p + 8, off + 8 + len) });
        }
        off += (8 + len + 3) & ~3;
      }
      return out;
    };

    const state = {
      kind: "StompUsbStandIn (browser stand-in, not physical hardware)",
      emmcMap: { ...emmcMap } as Record<string, number>,
      runs: 0,
      phase: "line6" as "line6" | "dfu" | "loader" | "running",
      dfuBytes: 0,
      emmcChecks: 0,
      sdramRegions: [] as { addr: number; length: number; crc: number }[],
      goTriggered: false,
      currentDevice: null as unknown,
      reset() {
        this.phase = "line6";
        this.dfuBytes = 0;
        this.emmcChecks = 0;
        this.sdramRegions = [];
        this.goTriggered = false;
        this.currentDevice = makeLine6();
      },
    };

    const makeLine6 = () => {
      let txSeq = 1;
      const outQ: Uint8Array[] = [];
      let waiter: ((b: Uint8Array) => void) | null = null;
      let closed = false;
      let entered = false;
      const push = (flags: number, data: Uint8Array) => {
        const sh = leWords([(flags << 24) | (txSeq << 8), 0x4000]);
        const body = flags & F_SYN ? concat([leWords([512 << 16]), sh, data]) : concat([sh, data]);
        const msg = pad4(
          concat([leWords([((flags & F_SYN ? 2 : 1) << 28) | (2 << 26) | body.length, REMOTE | (LOCAL << 16)]), body]),
        );
        txSeq = (txSeq + 1) & 0xff;
        if (waiter) {
          const w = waiter;
          waiter = null;
          w(msg);
        } else {
          outQ.push(msg);
        }
      };
      return {
        vendorId: 0x0e41,
        productId: 0x4246,
        configuration: {
          interfaces: [
            {
              interfaceNumber: 0,
              alternate: {
                interfaceClass: 0xff,
                endpoints: [
                  { endpointNumber: 1, direction: "out", type: "bulk", packetSize: 512 },
                  { endpointNumber: 1, direction: "in", type: "bulk", packetSize: 512 },
                ],
              },
            },
          ],
        },
        async open() {},
        async close() {
          closed = true;
          if (entered) {
            state.phase = "dfu";
            state.currentDevice = makeDfu();
          }
        },
        async selectConfiguration() {},
        async claimInterface() {},
        async releaseInterface() {},
        async transferIn() {
          if (outQ.length) {
            const b = outQ.shift()!;
            return { status: "ok", data: new DataView(b.buffer, b.byteOffset, b.byteLength) };
          }
          if (closed) throw new Error("closed");
          return new Promise((resolve) => {
            waiter = (b) => resolve({ status: "ok", data: new DataView(b.buffer, b.byteOffset, b.byteLength) });
          });
        },
        async transferOut(_ep: number, data: ArrayBufferView | ArrayBuffer) {
          const raw =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          for (const m of parseIn(raw)) {
            if (m.flags === null) continue;
            if (m.flags & F_SYN) push(F_SYN, new Uint8Array(0));
            else if (m.flags & F_DATA) {
              const d = m.data;
              if (d.length === 9 && d[0] === 0 && d[8] === 3) push(F_WIN, new Uint8Array(0));
              else if (d.length === 10 && d[0] === 1) push(F_DATA, concat([leWords([1, 2]), new Uint8Array(2)]));
              else if (d.length === 4 && d[0] === 0xaa && d[3] === 1) push(F_DATA, new Uint8Array([1, 4, 4, 4]));
              else if (d.length === 4 && d[0] === 0xaa && d[3] === 3) push(F_DATA, new Uint8Array(36));
              else if (d.length === 4 && d[0] === 0xaa && d[3] === 2) {
                entered = true;
                push(F_DATA, leWords([0]));
              }
            }
          }
          return { status: "ok" };
        },
      };
    };

    const makeDfu = () => {
      let bytes = 0;
      let manifested = false;
      return {
        vendorId: 0x1fc9,
        productId: 0x000c,
        configuration: { interfaces: [{ interfaceNumber: 0 }] },
        async open() {},
        async close() {
          if (manifested) {
            state.dfuBytes = bytes;
            state.phase = "loader";
            state.currentDevice = makeLoader();
          }
        },
        async selectConfiguration() {},
        async claimInterface() {},
        async releaseInterface() {},
        async controlTransferIn(setup: { requestType: string; request: number }) {
          if (setup.requestType === "standard" && setup.request === 6) {
            return { status: "ok", data: new DataView(new Uint8Array([9, 0x21, 1, 0, 0, 0, 8, 16, 1]).buffer) };
          }
          return { status: "ok", data: new DataView(new Uint8Array([0, 0, 0, 0, manifested ? 7 : 5, 0]).buffer) };
        },
        async controlTransferOut(setup: { request: number }, data?: ArrayBufferView | ArrayBuffer) {
          if (setup.request === 1) {
            const len = data ? (data instanceof ArrayBuffer ? data.byteLength : data.byteLength) : 0;
            if (len === 0) manifested = true;
            else bytes += len;
          }
          return { status: "ok" };
        },
      };
    };

    const makeLoader = () => {
      let curAddr = 0;
      let writeBase = 0;
      let parts: Uint8Array[] = [];
      let reqLen = 0;
      const writes = new Map<number, Uint8Array>();
      const flush = () => {
        if (parts.length) {
          const buf = concat(parts);
          writes.set(writeBase, buf);
          state.sdramRegions.push({ addr: writeBase, length: buf.length, crc: crc32(buf) });
          parts = [];
        }
      };
      return {
        vendorId: 0x1209,
        productId: 0x0001,
        configuration: { interfaces: [{ interfaceNumber: 0 }] },
        async open() {},
        async close() {},
        async selectConfiguration() {},
        async claimInterface() {},
        async releaseInterface() {},
        async controlTransferIn(setup: { request: number; value: number; index: number }) {
          if (setup.request === RB.REQ_INFO) {
            const buf = new Uint8Array(64);
            buf.set([0x52, 0x41, 0x4d, 0x42], 0);
            const v = new DataView(buf.buffer);
            [
              RB.VERSION,
              3,
              204,
              102,
              0,
              7_733_248,
              0,
              RB.HOOK_BASE,
              RB.STAGE_BASE,
              RB.DESC,
              RB.FREE_END,
              RB.CHUNK,
            ].forEach((x, i) => v.setUint32(4 + 4 * i, x >>> 0, true));
            return { status: "ok", data: v };
          }
          if (setup.request === RB.REQ_EMMC_CRC) {
            const first = (setup.value | (setup.index << 16)) >>> 0;
            const c = state.emmcMap[`${first}:${reqLen}`] ?? 0;
            state.emmcChecks++;
            return { status: "ok", data: new DataView(leWords([c, 0]).buffer) };
          }
          if (setup.request === RB.REQ_CRC) {
            flush();
            const d = writes.get(curAddr);
            return { status: "ok", data: new DataView(leWords([d && d.length === reqLen ? crc32(d) : 0]).buffer) };
          }
          throw new Error(`unknown vendor IN ${setup.request}`);
        },
        async controlTransferOut(
          setup: { request: number; value: number; index: number },
          data?: ArrayBufferView | ArrayBuffer,
        ) {
          const arg = (setup.value | (setup.index << 16)) >>> 0;
          if (setup.request === RB.REQ_ADDR) {
            flush();
            curAddr = arg;
            writeBase = arg;
          } else if (setup.request === RB.REQ_LEN) {
            reqLen = arg;
          } else if (setup.request === RB.REQ_DATA && data) {
            const raw =
              data instanceof ArrayBuffer
                ? new Uint8Array(data)
                : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            parts.push(raw.slice());
            curAddr += raw.length;
          } else if (setup.request === RB.REQ_GO) {
            flush();
            state.goTriggered = true;
            state.runs++;
            state.phase = "running";
            state.currentDevice = null;
          }
          return { status: "ok" };
        },
      };
    };

    state.reset();
    const g = globalThis as unknown as Record<string, unknown>;
    g.__STUDIO_STOMP_FAST_TIMING__ = true;
    g.__STUDIO_STOMP_STANDIN__ = state;
    g.__STUDIO_STOMP_USB__ = {
      async getDevices() {
        return state.currentDevice ? [state.currentDevice] : [];
      },
      async requestDevice() {
        if (!state.currentDevice) throw new Error("no stand-in device");
        return state.currentDevice;
      },
    };
  }, checksMap);
}

test("Try on HX Stomp warns before build on an incompatible sound and shows safety notice on a fitting one", async ({
  page,
}) => {
  await open(page, "create");
  await beginKind(page, "Utility");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });

  // Write a sound with 9 controls -> should fail precheck BEFORE building with actionable advice.
  const nineKnobs = `declare name "Too Many Knobs";
declare author "Tester";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare helix_class "utility";
declare helix_module "org.test.stomp.nine";
k(i) = hslider("K%i", 0.5, 0, 1, 0.01);
process = _ * (k(1)+k(2)+k(3)+k(4)+k(5)+k(6)+k(7)+k(8)+k(9)) / 9;
`;
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(nineKnobs);
  await expect(page.getByRole("heading", { name: "Too Many Knobs" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Try on HX Stomp" })).toBeEnabled();
  await page.getByRole("button", { name: "Try on HX Stomp" }).click();

  const dlg = page.getByRole("dialog");
  await expect(dlg).toContainText("Sound does not fit HX Stomp yet");
  await expect(dlg).toContainText("Remove 1 control");
  await expect(dlg).not.toContainText("NAM slot");
  await expect(dlg).not.toContainText("Install");
  await dlg.getByRole("button", { name: "Close" }).last().click();

  // Now fix the sound to 1 knob -> precheck passes, asks for .hxf once + shows short safety text.
  const oneKnob = `declare name "Easy Gain";
declare author "Tester";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare helix_class "utility";
declare helix_module "org.test.stomp.easy";
gain = hslider("Gain", 0.5, 0, 2, 0.01);
process = _ * gain;
`;
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(oneKnob);
  await expect(page.getByRole("heading", { name: "Easy Gain" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Try on HX Stomp" }).click();
  await expect(dlg).toContainText("Step 1: Choose your stock HX Stomp 3.80.0 firmware (.hxf)");
  await expect(dlg).toContainText("Read before your first HX Stomp run");
  await expect(dlg).toContainText("Unplug headphones and mute speakers first");
  await expect(dlg).toContainText("RAM run only");
});

test("one-click Try on HX Stomp builds in-page and runs over WebUSB stand-in (Run 1 and fast Run 2)", async ({
  page,
}) => {
  test.skip(!STOCK_HXF, "STOMP_E2E_STOCK_HXF not set");
  test.setTimeout(180_000);
  // Precompute stock eMMC CRCs from CLI plan if available, else read from plan checks dynamically after build
  const emmcMap: Record<string, number> = {};
  if (process.env.STOMP_E2E_CLI_PLAN) {
    const meta = JSON.parse(readFileSync(join(process.env.STOMP_E2E_CLI_PLAN, "plan.json"), "utf8")) as {
      checks: [number, number, number, number][];
    };
    for (const [first, count, crc] of meta.checks) emmcMap[`${first}:${count}`] = crc;
  }
  await injectStandIn(page, emmcMap);

  await open(page, "create");
  await beginKind(page, "Utility");
  await expect(page.getByText(/^Works\. Compiled in/)).toBeVisible({ timeout: 20_000 });

  const soundV1 = `declare name "Studio Gain";
declare author "Tester";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare helix_class "utility";
declare helix_module "org.test.stomp.studiogain";
gain = hslider("Gain", 0.5, 0, 2, 0.01);
process = _ * gain;
`;
  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(soundV1);
  await expect(page.getByRole("heading", { name: "Studio Gain" })).toBeVisible({ timeout: 20_000 });

  // ---- RUN 1 (first time: click Try on HX Stomp -> pick .hxf once -> tick safety -> click Run from RAM) ----
  const tRun1Start = Date.now();
  await page.getByRole("button", { name: "Try on HX Stomp" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.locator('input[type="file"]').setInputFiles(STOCK_HXF);

  // Wait for automatic in-page build + patch to complete
  await expect(dlg.getByText("Ready for HX Stomp RAM run")).toBeVisible({ timeout: 90_000 });

  // If emmcMap was empty, populate it from the page's built plan so the stand-in simulates stock 3.80.0 eMMC
  if (Object.keys(emmcMap).length === 0) {
    await page.evaluate(() => {
      const g = globalThis as unknown as {
        __STUDIO_STOMP_LAST_PLAN__?: { plan: { checks: [number, number, number, number][] } };
        __STUDIO_STOMP_STANDIN__?: { emmcMap: Record<string, number> };
      };
      if (g.__STUDIO_STOMP_LAST_PLAN__ && g.__STUDIO_STOMP_STANDIN__) {
        for (const [first, count, crc] of g.__STUDIO_STOMP_LAST_PLAN__.plan.checks) {
          g.__STUDIO_STOMP_STANDIN__.emmcMap[`${first}:${count}`] = crc;
        }
      }
    });
  }

  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Run from RAM on HX Stomp" }).click();
  await expect(dlg.getByText("Running from HX Stomp RAM")).toBeVisible({ timeout: 30_000 });
  const run1Ms = Date.now() - tRun1Start;

  const standInRun1 = await page.evaluate(() => {
    const g = globalThis as unknown as {
      __STUDIO_STOMP_STANDIN__: {
        runs: number;
        phase: string;
        dfuBytes: number;
        emmcChecks: number;
        sdramRegions: { addr: number; length: number; crc: number }[];
        goTriggered: boolean;
      };
      __STUDIO_STOMP_LAST_PLAN__: {
        buildMs: number;
        displayName: string;
        category: string;
        presetId: number;
        dspCost: number;
        ohx: Uint8Array;
        plan: {
          regions: { addr: number; label: string; bytes: Uint8Array }[];
          checks: [number, number, number, number][];
        };
      };
    };
    return {
      standIn: g.__STUDIO_STOMP_STANDIN__,
      buildMs: g.__STUDIO_STOMP_LAST_PLAN__.buildMs,
      displayName: g.__STUDIO_STOMP_LAST_PLAN__.displayName,
      category: g.__STUDIO_STOMP_LAST_PLAN__.category,
      ohx: Array.from(g.__STUDIO_STOMP_LAST_PLAN__.ohx),
      regions: g.__STUDIO_STOMP_LAST_PLAN__.plan.regions.map((r) => ({
        addr: r.addr,
        label: r.label,
        bytes: Array.from(r.bytes),
      })),
      checks: g.__STUDIO_STOMP_LAST_PLAN__.plan.checks,
    };
  });

  expect(standInRun1.standIn.runs).toBe(1);
  expect(standInRun1.standIn.phase).toBe("running");
  expect(standInRun1.standIn.goTriggered).toBe(true);
  expect(standInRun1.standIn.dfuBytes).toBe(4112);
  expect(standInRun1.standIn.emmcChecks).toBe(standInRun1.checks.length);
  expect(standInRun1.standIn.sdramRegions.length).toBe(standInRun1.regions.length);

  if (OUT_DIR) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, "browser_v1.ohx"), new Uint8Array(standInRun1.ohx));
    const planDir = join(OUT_DIR, "browser_v1_plan");
    mkdirSync(planDir, { recursive: true });
    const metaRegions = standInRun1.regions.map((r, i) => {
      const file = `${String(i).padStart(2, "0")}_${r.addr.toString(16).padStart(8, "0")}.bin`;
      writeFileSync(join(planDir, file), new Uint8Array(r.bytes));
      return { addr: r.addr, file, label: r.label };
    });
    writeFileSync(join(planDir, "plan.json"), JSON.stringify({ regions: metaRegions, checks: standInRun1.checks }));
  }

  await dlg.getByRole("button", { name: "Close" }).last().click();

  // ---- RUN 2 (after editing sound: NO .hxf picker, NO safety checkbox -> only 2 clicks!) ----
  await page.evaluate(() => {
    const g = globalThis as unknown as { __STUDIO_STOMP_STANDIN__: { reset(): void } };
    g.__STUDIO_STOMP_STANDIN__.reset();
  });
  const soundV2 = soundV1.replace('hslider("Gain", 0.5, 0, 2, 0.01)', 'hslider("Gain", 0.75, 0, 2, 0.01)');
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(soundV2);

  const tRun2Start = Date.now();
  await page.getByRole("button", { name: "Try on HX Stomp" }).click();
  await expect(dlg).not.toContainText("Step 1: Choose your stock");
  await expect(dlg).not.toContainText("Read before your first HX Stomp run");
  await expect(dlg.getByText("Ready for HX Stomp RAM run")).toBeVisible({ timeout: 90_000 });
  await dlg.getByRole("button", { name: "Run from RAM on HX Stomp" }).click();
  await expect(dlg.getByText("Running from HX Stomp RAM")).toBeVisible({ timeout: 30_000 });
  const run2Ms = Date.now() - tRun2Start;

  const timing = { run1Ms, run2Ms, run1BuildMs: standInRun1.buildMs };
  if (OUT_DIR) {
    writeFileSync(join(OUT_DIR, "timing.json"), JSON.stringify(timing, null, 2));
  }
  expect(run2Ms).toBeLessThan(90_000);
});
