// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds a sound for the unit in this page (public/unit/builder.mjs): soundc in builder.wasm, with
// the Faust compiler of the page, plus the in-browser HX Stomp 3.80.0 RAM-run firmware patcher.
// Runs in a worker, one build each (src/lib/unitbuild.worker.ts, src/lib/stompbuild.worker.ts).
import { Faust } from "../faust/faust.mjs";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const STAGES = {
  process: "Reading the program",
  effect: "Reading the effect after the voices",
  build: "Making the program for the unit",
  measure: "Measuring it on a simulated DSP",
  patch: "Patching HX Stomp firmware",
};

/** The builder's WebAssembly module: texts in and out of its memory, and Faust when it asks. */
class Builder {
  #x;
  #faust;
  #on;
  #written = 0;
  // TRLC-LINKS: REQ-SND-729
  constructor(faust, on) {
    this.#faust = faust;
    this.#on = on;
  }
  // TRLC-LINKS: REQ-SND-729
  async load(code) {
    const host = {
      // TRLC-LINKS: REQ-SND-729
      faust: (at, len) => this.#compile(this.#read(at, len)),
      // TRLC-LINKS: REQ-SND-729
      written: () => this.#written,
      // TRLC-LINKS: REQ-SND-730
      measured: (done, of) => this.#on(STAGES.measure, done / of),
    };
    this.#x = (await WebAssembly.instantiate(code, { host })).instance.exports;
    if (this.#faust) {
      this.#faust.patchLibraries((file, text) => {
        const name = encoder.encode(file);
        const old = encoder.encode(text);
        this.#x.patch(this.#give(name, old), name.length, old.length);
        return this.#read(this.#x.text(), this.#x.text_len());
      });
    }
  }
  // TRLC-LINKS: REQ-SND-729
  #read(at, len) {
    return decoder.decode(new Uint8Array(this.#x.memory.buffer, at, len));
  }
  #readBytes(at, len) {
    return new Uint8Array(this.#x.memory.buffer).slice(at, at + len);
  }
  // TRLC-LINKS: REQ-SND-729
  #give(...parts) {
    const at = this.#x.alloc(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((to, p) => {
      new Uint8Array(this.#x.memory.buffer).set(p, to);
      return to + p.length;
    }, at);
    return at;
  }
  /** One program of the sound as C. */
  // TRLC-LINKS: REQ-SND-729, REQ-SND-730
  #compile(job) {
    const { name, source, files, args } = JSON.parse(job);
    this.#on(args.includes("effect") ? STAGES.effect : STAGES.process, null);
    const cn = args[args.indexOf("-cn") + 1];
    const out = this.#faust.translate({ source, files, name: cn, file: `${name}.dsp`, lang: "c", args });
    const error = out.ok ? "" : asFaustSays(out.diagnostics[0]);
    const answer = encoder.encode(JSON.stringify({ c: out.text ?? "", json: out.json ?? "", error }));
    this.#written = answer.length;
    this.#on(STAGES.build, null);
    return this.#give(answer);
  }
  // TRLC-LINKS: REQ-SND-729
  build(req) {
    const asked = encoder.encode(JSON.stringify(req));
    this.#x.build(this.#give(asked), asked.length);
    const report = JSON.parse(this.#read(this.#x.text(), this.#x.text_len()));
    const at = this.#x.module();
    return report.ok ? { ...report, ohx: this.#readBytes(at, this.#x.module_len()) } : report;
  }
  loadStompStock(stockHxf) {
    const ptr = this.#give(stockHxf);
    this.#x.stomp_load_stock(ptr, stockHxf.length);
    const rep = JSON.parse(this.#read(this.#x.text(), this.#x.text_len()));
    return rep.ok ? { ...rep, cache: this.#readBytes(this.#x.stomp_blob(), this.#x.stomp_blob_len()) } : rep;
  }
  loadStompCache(cache) {
    const ptr = this.#give(cache);
    this.#x.stomp_load_cache(ptr, cache.length);
    return JSON.parse(this.#read(this.#x.text(), this.#x.text_len()));
  }
  buildStompRam(ohx, opts = {}) {
    const optsBytes = encoder.encode(JSON.stringify(opts));
    const ptr = this.#give(ohx, optsBytes);
    this.#x.stomp_build_ram(ptr, ohx.length, optsBytes.length);
    const rep = JSON.parse(this.#read(this.#x.text(), this.#x.text_len()));
    if (!rep.ok) return rep;
    const blob = this.#readBytes(this.#x.stomp_blob(), this.#x.stomp_blob_len());
    const regions = rep.regions.map((r) => ({
      addr: r.addr,
      label: r.label,
      bytes: blob.slice(r.offset, r.offset + r.length),
    }));
    return { ...rep, plan: { regions, checks: rep.checks } };
  }
  patchStompHxf(stockHxf, ohx, opts = {}) {
    const optsBytes = encoder.encode(JSON.stringify(opts));
    const hdr = new Uint8Array(8);
    const v = new DataView(hdr.buffer);
    v.setUint32(0, stockHxf.length, true);
    v.setUint32(4, ohx.length, true);
    const total = hdr.length + stockHxf.length + ohx.length + optsBytes.length;
    const ptr = this.#give(hdr, stockHxf, ohx, optsBytes);
    this.#x.stomp_patch_hxf(ptr, total);
    const rep = JSON.parse(this.#read(this.#x.text(), this.#x.text_len()));
    return rep.ok ? { ...rep, hxf: this.#readBytes(this.#x.stomp_blob(), this.#x.stomp_blob_len()) } : rep;
  }
}
/** The message in Faust's own form, which soundc reads the place from. */
// TRLC-LINKS: REQ-SND-702
function asFaustSays({ file, line, message }) {
  return file ? `${file}:${line} : ERROR : ${message}` : `ERROR : ${message}`;
}

async function fetchCode(options) {
  return options.code ?? (await (await fetch(new URL("builder.wasm", import.meta.url))).arrayBuffer());
}

/**
 * @param {import("../src/lib/unitbuild.ts").BuildRequest} req
 * @param {(stage: string, done: number | null) => void} on
 * @param {{ code?: BufferSource }} options the module itself, for a program that is not a page
 * @returns {Promise<import("../src/lib/unitbuild.ts").BuildResult>}
 */
// TRLC-LINKS: REQ-SND-729
export async function build(req, on, options = {}) {
  on("Loading the builder", null);
  const code = await fetchCode(options);
  const b = new Builder(await Faust.load(), on);
  await b.load(code);
  on(STAGES.build, null);
  return b.build(req);
}

/** Validate and unpack a stock HX Stomp 3.80.0 .hxf into a compact local cache (Entries 0, 2, 3, 4). */
export async function loadStompStock(stockHxf, on = () => {}, options = {}) {
  on("Checking stock HX Stomp firmware", null);
  const b = new Builder(null, on);
  await b.load(await fetchCode(options));
  return b.loadStompStock(stockHxf);
}

/** Patch cached HX Stomp 3.80.0 firmware for an already-compiled .ohx and build its RAM-run plan. */
export async function buildStompRam(input, on = () => {}, options = {}) {
  const { cache, ohx, opts = {} } = input;
  on(STAGES.patch, null);
  const b = new Builder(null, on);
  await b.load(await fetchCode(options));
  const loaded = b.loadStompCache(cache);
  if (!loaded.ok) return loaded;
  return b.buildStompRam(ohx, opts);
}

/** Compile a 16-sample .ohx from source AND patch cached HX Stomp firmware into a RAM-run plan in one pass. */
export async function buildStompFromSource(input, on = () => {}, options = {}) {
  const { cache, req, opts = {} } = input;
  on("Loading the builder", null);
  const code = await fetchCode(options);
  const b = new Builder(await Faust.load(), on);
  await b.load(code);
  on(STAGES.build, null);
  const built = b.build({ ...req, blockSize: 16 });
  if (!built.ok || !built.ohx) return { ok: false, diagnostics: built.diagnostics };
  on(STAGES.patch, null);
  const loaded = b.loadStompCache(cache);
  if (!loaded.ok) return { ok: false, diagnostics: built.diagnostics, ohx: built.ohx, error: loaded.error };
  const stomp = b.buildStompRam(built.ohx, opts);
  return { ok: stomp.ok, diagnostics: built.diagnostics, ohx: built.ohx, stomp, error: stomp.error };
}

/** Full stock .hxf + .ohx -> patched .hxf in WebAssembly (used to verify CLI byte equality). */
export async function patchStompHxf(input, options = {}) {
  const { stockHxf, ohx, opts = {} } = input;
  const b = new Builder(null, () => {});
  await b.load(await fetchCode(options));
  return b.patchStompHxf(stockHxf, ohx, opts);
}
