// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Builds the shelf of public/library: every part of a Faust sound that can stand in another sound, taken out, played,
// and as loud as what goes in (src/workshop/shelf.ts).
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { phrase } from "../src/audio/phrases.ts";

const { compileSound } = await import("../src/lib/faustmodule.ts");
const { parse } = await import("../src/workshop/parse.ts");
const { sourceOf } = await import("../src/workshop/lift.ts");
const { measure } = await import("../src/workshop/measure.ts");
const { spectrumAt } = await import("../src/workshop/change.ts");
const { BORROWED, candidates, shelfText, takenOut } = await import("../src/workshop/shelf.ts");
const { GROUPS } = await import("../src/workshop/shelfwords.ts");

const SR = 48000;
const SILENT = -66; // dB
/** Four seconds of the riff show how loud a part is and how bright. */
const riff = phrase("riff");
const SHORT = 4 * SR;
const PHRASE = { ...riff, left: riff.left.slice(0, SHORT), right: riff.right?.slice(0, SHORT), length: SHORT };
// TRLC-LINKS: REQ-SND-981
function played({ info, spec }) {
  const values = info.params.map((p) => p.def);
  return measure({ spec, values, taps: { main: [], effect: [] }, phrase: PHRASE })[0];
}
/** The middle of the spectrum in Hz, counted in octaves as the ear does. */
// TRLC-LINKS: REQ-SND-981
function brightness({ wave }) {
  let [sum, all] = [0, 0];
  for (let at = 0; at + 2048 <= wave.length; at += 4096)
    spectrumAt(wave, at).forEach((db, i) => {
      const hz = (i * SR) / 2048;
      if (hz < 60) return;
      const e = 10 ** (db / 10);
      sum += e * Math.log2(hz);
      all += e;
    });
  return Math.round(2 ** (sum / all));
}
// TRLC-LINKS: REQ-SND-981
function about({ info }) {
  const { title, author, license, description, cls, tags } = info;
  return { title, author, license, description, cls, tags };
}
/** A part as loud as what goes in; null for one that is silent or not finite. */
// TRLC-LINKS: REQ-SND-982
function evened(c, { lanes, nIn, nOut }, { s, of, alone, was }) {
  // TRLC-LINKS: REQ-SND-982
  const textAt = (by) => shelfText(c, s, { lanes, about: of, loud: { by, nIn, nOut, push: c.thing.push } });
  const first = alone(textAt(1));
  const m = first.ok ? played(first) : null;
  if (!m?.wave.every(Number.isFinite) || m.loud < SILENT) return null;
  const text = textAt(10 ** ((was.loud - m.loud) / 20));
  return { text, now: alone(text) };
}
/** The parts of one sound, each with its text; one that is silent or not finite stays away. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-981
async function partsOf(faust, { slug, source, info }, { files, was }) {
  const s = sourceOf(parse(source), files);
  const of = about({ info });
  // TRLC-LINKS: REQ-SND-980
  const alone = (text) => compileSound(faust, `${text}\nprocess = ${BORROWED};`, "");
  // TRLC-LINKS: REQ-SND-980
  const ends = async ({ code, keys }) => {
    const r = keys.length ? null : alone(code);
    return r?.ok && !r.info.params.length ? { nIn: r.info.nIn, nOut: r.info.nOut } : null;
  };
  const out = [];
  for (const c of candidates(s, of)) {
    const taken = await takenOut(c, s, ends);
    const got = taken && evened(c, taken, { s, of, alone, was });
    if (!got) continue;
    const { text, now } = got;
    if (!now.ok) throw new Error(`${slug}: ${c.title} does not compile on the shelf`);
    const id = `${slug}-${c.whole ? "whole" : c.d.name}`.replace(/[^\w-]+/g, "-");
    const { nIn, nOut } = taken;
    const about = { id, from: of.title, title: c.title, says: c.says, tags: of.tags };
    out.push({ thing: c.thing, kind: { ...about, nIn, nOut, bright: brightness(played(now)) }, text });
  }
  return out;
}
/** One box for each thing that is heard, its kinds from dark to bright. */
// TRLC-LINKS: REQ-SND-981
function boxes(parts) {
  const by = new Map();
  for (const { thing, kind } of parts) {
    const key = `${thing.group} ${thing.name}`;
    if (!by.has(key)) by.set(key, { ...thing, says: thing.says ?? kind.says, kinds: [] });
    by.get(key).kinds.push(kind);
  }
  const all = [...by.values()].map((b) => ({ ...b, kinds: b.kinds.sort((x, y) => x.bright - y.bright) }));
  return all.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || b.kinds.length - a.kinds.length);
}
/** Writes `shelf.json` and a file for each part below `out`; the sounds are {slug, source, info}. */
// TRLC-LINKS: REQ-SND-980, REQ-SND-981
export async function buildShelf(faust, sounds, { out, libraries, kept }) {
  const programs = new Map(libraries.map(([path, text]) => [basename(path), parse(text)]));
  // TRLC-LINKS: REQ-SND-980
  const files = (name) => programs.get(name);
  const was = played(compileSound(faust, "process = _;", ""));
  const parts = [];
  for (const s of sounds) parts.push(...(await kept(s, () => partsOf(faust, s, { files, was }))));
  mkdirSync(join(out, "shelf"), { recursive: true });
  for (const { kind, text } of parts) writeFileSync(join(out, "shelf", `${kind.id}.dsp`), text);
  const all = boxes(parts);
  writeFileSync(join(out, "shelf.json"), JSON.stringify(all));
  return { boxes: all.length, parts: parts.length };
}
