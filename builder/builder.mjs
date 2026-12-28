// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds a sound for the unit in this page (public/unit/builder.mjs): soundc in builder.wasm, with
// the Faust compiler of the page. Runs in a worker, one build each (src/lib/unitbuild.worker.ts).
import { Faust } from "../faust/faust.mjs";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const STAGES = {
  process: "Reading the program",
  effect: "Reading the effect after the voices",
  build: "Making the program for the unit",
  measure: "Measuring it on a simulated DSP",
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
    this.#faust.patchLibraries((file, text) => {
      const name = encoder.encode(file);
      const old = encoder.encode(text);
      this.#x.patch(this.#give(name, old), name.length, old.length);
      return this.#read(this.#x.text(), this.#x.text_len());
    });
  }
  // TRLC-LINKS: REQ-SND-729
  #read(at, len) {
    return decoder.decode(new Uint8Array(this.#x.memory.buffer, at, len));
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
    return report.ok
      ? { ...report, ohx: new Uint8Array(this.#x.memory.buffer).slice(at, at + this.#x.module_len()) }
      : report;
  }
}
/** The message in Faust's own form, which soundc reads the place from. */
// TRLC-LINKS: REQ-SND-702
function asFaustSays({ file, line, message }) {
  return file ? `${file}:${line} : ERROR : ${message}` : `ERROR : ${message}`;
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
  const code = options.code ?? (await (await fetch(new URL("builder.wasm", import.meta.url))).arrayBuffer());
  const b = new Builder(await Faust.load(), on);
  await b.load(code);
  on(STAGES.build, null);
  return b.build(req);
}
