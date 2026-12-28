// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Presets: the list, and the open one.
import type { Preset } from "../../lib/preset.ts";
import { pickFiles } from "../../state/files.ts";
import { createPreset, openPreset, preset, presets, soundOf } from "../../state/presets.ts";
import { importFiles } from "../../state/share.ts";
import { Icon } from "../../ui/icons.tsx";
import { IconButton } from "../../ui/parts.tsx";
import { ReadyList } from "../../ui/readylist.tsx";
import { WhenLoaded } from "../../ui/whenloaded.tsx";
import { Rig } from "./rig.tsx";

const chooseFile = (): void => void pickFiles(".json", true).then(importFiles);
// TRLC-LINKS: REQ-SND-742, REQ-SND-743
export function Presets() {
  const p = preset.value;
  return (
    <div class="presets">
      <aside class="rail" aria-label="Presets">
        <div class="row railhead">
          <h2 class="legend grow">Presets</h2>
          <IconButton icon="import" label="Import a preset file" onClick={chooseFile} />
          <button class="btn" onClick={createPreset}>
            <Icon name="plus" />
            New
          </button>
        </div>
        <ul>
          <li>
            <button aria-pressed={!p} onClick={() => openPreset(null)}>
              <b class="cut">Ready presets</b>
            </button>
          </li>
          {presets.value.map((x) => (
            <Entry key={x.id} p={x} on={x.id === p?.id} />
          ))}
        </ul>
      </aside>
      <WhenLoaded>{() => (p ? <Rig key={p.id} p={p} /> : <NoPreset />)}</WhenLoaded>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-755
function NoPreset() {
  return (
    <section class="welcome wide" aria-label="Start">
      <h2 class="name">Build a rig</h2>
      <p>
        A preset is a chain of sounds for the guitar, one for the keys and one for the drums, with eight snapshots of
        their settings and a job for every footswitch.
      </p>
      <button class="btn main" onClick={createPreset}>
        <Icon name="plus" />
        New preset
      </button>
      <h3 class="legend">Or start from one of these</h3>
      <ReadyList />
    </section>
  );
}
/** The chain in small, in the colours of its sounds. */
// TRLC-LINKS: REQ-SND-742
function Entry({ p, on }: { p: Preset; on: boolean }) {
  return (
    <li>
      <button aria-pressed={on} onClick={() => openPreset(p.id)}>
        <b class="cut">{p.name}</b>
        <span class="minichain">
          {p.blocks.map((b) => (
            <i key={b.key} data-cls={soundOf(b)?.info.cls ?? "utility"} />
          ))}
        </span>
      </button>
    </li>
  );
}
