// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Building and saving a 16-sample .ohx sound module and compatibility report for hxtra.
import { signal } from "@preact/signals";
import { checkHxtra, type HxtraReport } from "../lib/hxtra.ts";
import { presetsText } from "../lib/moduletext.ts";
import { type ModuleFile, readModule } from "../lib/ohx.ts";
import type { Watch } from "../lib/unitbuild.ts";
import { buildFile, wholeSource } from "./build.ts";
import { fileName, giveFile } from "./files.ts";
import { runJob } from "./jobs.ts";
import { panelOf, type Sound } from "./library.ts";

/** The sound currently open in the hxtra export dialog. */
export const exportingHxtra = signal<Sound | null>(null);

export interface HxtraBuilt {
  module: ModuleFile;
  report: HxtraReport;
}

const NOT_BUILT = "The sound could not be built for hxtra.";

/** Build a sound for 16-sample blocks and run the hxtra compatibility & import check. */
export async function buildForHxtra(s: Sound, allowStereoFold = false): Promise<HxtraBuilt | null> {
  let out: HxtraBuilt | null = null;
  await runJob(s.id, NOT_BUILT, async (w: Watch) => {
    const { info, lang, presets, experimental = false } = s;
    const { ohx } = await buildFile(
      {
        source: await wholeSource(s),
        lang,
        ui: await panelOf(s),
        presets: presetsText(info.module, presets),
        name: info.title,
        experimental,
        blockSize: 16,
      },
      w,
    );
    const module = await readModule(ohx);
    out = { module, report: checkHxtra(module, { allowStereoFold }) };
  });
  return out;
}

/** Save the compiled 16-sample .ohx file and its plain-text compatibility check report. */
export async function saveHxtraExport(s: Sound, built: HxtraBuilt): Promise<void> {
  const base = fileName(s.info.title, "ohx").replace(/\.ohx$/, "");
  await giveFile(built.module.bytes, `${base}-hxtra.ohx`);
  await giveFile(built.report.reportText, `${base}-hxtra-report.txt`);
}
