// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit file of a sound: as it was received, from the library, from the cache, or built now.
import { signal } from "@preact/signals";
import { collect } from "../lib/bundle.ts";
import { hex, sha256 } from "../lib/bytes.ts";
import type { Diagnostic } from "../lib/diagnostics.ts";
import { presetsText } from "../lib/moduletext.ts";
import { type ModuleFile, measuredOf, readModule, writeModule } from "../lib/ohx.ts";
import { type BuildRequest, type BuildResult, builder, type UnitBuilder, type Watch } from "../lib/unitbuild.ts";
import { fail, recall, remember } from "./app.ts";
import { db } from "./db.ts";
import { panelOf, type Sound, sharedFile, sourceOf } from "./library.ts";
import { seedFor } from "./makers.ts";

/** The way to build here; null until it is known. */
export const unitBuilder = signal<UnitBuilder | null>(null);
// TRLC-LINKS: REQ-SND-729
export async function findBuilder(): Promise<void> {
  unitBuilder.value = await builder();
}

export class BuildError extends Error {
  readonly diagnostics: Diagnostic[];
  // TRLC-LINKS: REQ-SND-702
  constructor(d: Diagnostic[]) {
    super(d.find((x) => x.severity === "error")?.message ?? "The sound could not be built for the unit.");
    this.diagnostics = d;
  }
}
/** Raise when a build of the same source would come out differently. */
const BUILD_FORMAT = 4;
// TRLC-LINKS: REQ-SND-730
async function cacheKey(r: BuildRequest): Promise<string> {
  return hex(await sha256(new TextEncoder().encode(JSON.stringify([BUILD_FORMAT, r]))));
}
const LAST = "build-seconds";
/** What a build took on our computers, from a small effect to a large one. */
export const BUILD_TIME = "20 seconds to 3 minutes";
/** One build, during which the player sees how long the last one took on this computer, or what the first may take. */
// TRLC-LINKS: REQ-SND-730
async function timed(r: BuildRequest, w: Watch): Promise<BuildResult> {
  const start = Date.now();
  const last = Number(recall(LAST));
  w.usual?.(last ? `the last build took ${last} s` : `a build takes about ${BUILD_TIME}`);
  try {
    const result = await (await builder()).build(r, w);
    if (result.ok) remember(LAST, String(Math.round((Date.now() - start) / 1000)));
    return result;
  } finally {
    w.usual?.("");
  }
}
/** A unit file, and what the builder had to say of it: it is made, and something in it may still be wrong. */
export interface Built {
  ohx: Uint8Array;
  remarks: Diagnostic[];
}
/** Builds a source, or takes the build that was made before. */
// TRLC-LINKS: REQ-SND-652, REQ-SND-729, REQ-SND-730
export async function buildFile(r: BuildRequest, w: Watch): Promise<Built> {
  const key = await cacheKey(r);
  const old = await db.get<Built>("builds", key).catch(() => undefined);
  if (old) return old;
  w.on("Building", null);
  const { ok, ohx, diagnostics } = await timed(r, w);
  if (!ok || !ohx) throw new BuildError(diagnostics);
  // What it only informs of, the size, is shown with the size.
  const built = { ohx, remarks: diagnostics.filter((d) => d.severity !== "info") };
  void db.put("builds", key, { ...built, at: Date.now() }).catch(fail);
  return built;
}

/** The studio says yes for it on the unit, so it has to be the very file that the library names. */
// TRLC-LINKS: REQ-SND-650, REQ-SND-731
async function fromLibrary({ ohx, unitId }: Sound): Promise<ModuleFile> {
  const r = await fetch(`library/${ohx}`);
  if (!r.ok) throw new Error("The unit file of this sound is missing from the library.");
  const m = await readModule(new Uint8Array(await r.arrayBuffer()));
  if (m.id !== unitId) throw new Error("The unit file of this sound is not the one that the library names.");
  return m;
}
/** The source with the shared files it needs. */
// TRLC-LINKS: REQ-SND-726, REQ-SND-729
export async function wholeSource(s: Sound): Promise<string> {
  return collect(await sourceOf(s), sharedFile);
}
/** The last sound that was built: its text, and what the build gave. */
export interface LastBuilt {
  id: string;
  source: string;
  remarks: Diagnostic[];
  cycles: number;
  experimental: boolean;
}
export const lastBuilt = signal<LastBuilt | null>(null);
/** The sounds that were built since the studio was opened: they are not built a second time. */
export const builtHere = signal<ReadonlySet<string>>(new Set());
// TRLC-LINKS: REQ-SND-652, REQ-SND-729
export async function buildSound(s: Sound, w: Watch): Promise<Uint8Array> {
  const { info, lang, presets, experimental = false } = s;
  const { ohx, remarks } = await buildFile(
    {
      source: await wholeSource(s),
      lang,
      ui: await panelOf(s),
      presets: presetsText(info.module, presets),
      name: info.title,
      experimental,
    },
    w,
  );
  const { cycles } = measuredOf(await readModule(ohx));
  lastBuilt.value = { id: s.id, source: await sourceOf(s), remarks, cycles, experimental };
  builtHere.value = new Set(builtHere.value).add(s.id);
  return ohx;
}
/** Signed with the player's key, if it is the player's. */
// TRLC-LINKS: REQ-SND-656, REQ-SND-725, REQ-SND-729
async function make(s: Sound, w: Watch): Promise<Uint8Array> {
  const built = await buildSound(s, w);
  const seed = seedFor(s);
  return seed ? writeModule(await readModule(built), seed) : built;
}
/** Has this sound no unit file yet, and can one be made here? */
// TRLC-LINKS: REQ-SND-799
export function isBuiltFirst(s: Sound): boolean {
  return !(s.file ?? s.ohx) && canBuild();
}
// TRLC-LINKS: REQ-SND-729
export function canBuild(): boolean {
  return (unitBuilder.value?.id ?? "none") !== "none";
}
// TRLC-LINKS: REQ-SND-731
export async function unitFile(s: Sound, w: Watch): Promise<ModuleFile> {
  if (s.ohx && !s.file) return fromLibrary(s);
  return readModule(s.file ?? (await make(s, w)));
}
