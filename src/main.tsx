// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { render } from "preact";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/commit-mono/400.css";
import "@fontsource/commit-mono/600.css";
import "./styles/base.css";
import "./styles/panel.css";
import "./styles/pages.css";
import "./styles/practice.css";
import "./styles/workshop.css";
import { App } from "./app.tsx";
import { fail } from "./state/app.ts";
import { findBuilder } from "./state/build.ts";
import { loadData, takeData } from "./state/data.ts";
import { db, unstored } from "./state/db.ts";
import { restoreDoc } from "./state/doc.ts";
import { bringBack } from "./state/held.ts";
import { loadIdentity, takeIdentity } from "./state/identity.ts";
import { readKept } from "./state/keepstore.ts";
import { loadLibrary, loadOwn, takeSound } from "./state/library.ts";
import { loadNotes, takeNote } from "./state/notes.ts";
import { clearOldBuilds } from "./state/oldbuilds.ts";
import { loadPresets, takePreset } from "./state/presets.ts";
import { connectAtStart } from "./state/unit.ts";
import { keepFocus } from "./ui/keptfocus.ts";

/** All that is the player's own. The page is shown after it: nothing can be changed before it has been read. */
// TRLC-LINKS: REQ-SND-721, REQ-SND-794
async function readOwn(): Promise<void> {
  db.watch("sounds", takeSound);
  db.watch("presets", takePreset);
  db.watch("data", takeData);
  for (const take of [takeIdentity, takeNote]) db.watch("kv", take);
  addEventListener("beforeunload", (e) => void (unstored.value.size && e.preventDefault()));
  const own = [loadIdentity(), loadNotes(), loadData(), loadOwn(), loadPresets()];
  await Promise.all(own.map((p) => p.catch((e: unknown) => fail(e))));
  await restoreDoc().catch(fail);
}
// TRLC-LINKS: REQ-SND-062, REQ-SND-721, REQ-SND-755
async function start(): Promise<void> {
  readKept();
  await readOwn();
  keepFocus();
  render(<App />, document.getElementById("app")!);
  await Promise.all([findBuilder().catch(fail), loadLibrary()]);
  await bringBack().catch(fail);
  await connectAtStart();
  await clearOldBuilds();
}
void start().catch(fail);
