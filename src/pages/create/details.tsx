// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The declarations of a sound as a form.
import { useState } from "preact/hooks";
import { Ask } from "../../dialogs/dialog.tsx";
import type { ModuleInfo, SoundSize } from "../../lib/faustui.ts";
import { CLASSES, type SoundClass } from "../../lib/ohx.ts";
import { setDeclares } from "../../lib/source.ts";
import { versionOf } from "../../lib/version.ts";
import { doc, replaceSource } from "../../state/doc.ts";
import { ownModule } from "../../state/modulename.ts";
import { CLASS_NAME } from "../../ui/icons.tsx";
import { Labelled, Pick, WHOLE } from "../../ui/parts.tsx";

type Field =
  "name" | "helix_class" | "author" | "version" | "license" | "tags" | "description" | "helix_module" | "helix_size";
type Fields = Record<Field, string>;
// TRLC-LINKS: REQ-SND-703
function fieldsOf(i: ModuleInfo): Fields {
  return {
    name: i.title,
    helix_class: i.cls,
    author: i.author,
    version: i.version,
    license: i.license,
    tags: i.tags.join(", "),
    description: i.description,
    helix_module: i.module,
    helix_size: i.size,
  };
}
// TRLC-LINKS: REQ-SND-703
function tidy(tags: string): string {
  return tags
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .join(",");
}
const TEXTS: [Field, string][] = [
  ["author", "Made by"],
  ["version", "Version"],
  ["tags", "Tags, with commas"],
  ["license", "Licence (SPDX)"],
];
const SIZES: [SoundSize, string][] = [
  ["normal", "Normal: shares a DSP with other sounds"],
  ["large", "Large: has one of the two DSPs for itself"],
  ["unit", "Whole unit: uses both DSPs, nothing runs beside it"],
];
const KINDS = CLASSES.map((c): [SoundClass, string] => [c, CLASS_NAME[c]]);

/** The module name of a sound that was never stored goes with its name and its kind; that of a stored one stays. */
// TRLC-LINKS: REQ-SND-675
function moduleFor(old: Fields, now: Fields): string {
  const stays = now.helix_module !== old.helix_module || doc.value!.base !== undefined;
  if (stays || (now.name === old.name && now.helix_class === old.helix_class)) return now.helix_module;
  return ownModule({ cls: now.helix_class as SoundClass, title: now.name.trim(), id: doc.value!.id });
}
/** Writes only what was changed into the source. */
// TRLC-LINKS: REQ-SND-675, REQ-SND-703
function write(old: Fields, now: Fields): void {
  const next = { ...now, tags: tidy(now.tags), helix_module: moduleFor(old, now) };
  const changed = (Object.keys(old) as Field[]).filter((k) => next[k] !== old[k]);
  if (changed.length)
    replaceSource(setDeclares(doc.value!.source, Object.fromEntries(changed.map((k) => [k, next[k].trim()]))));
}
// TRLC-LINKS: REQ-SND-678, REQ-SND-703, REQ-SND-733
export function Details({ i, onClose }: { i: ModuleInfo; onClose: () => void }) {
  const [f, setF] = useState(fieldsOf(i));
  const put = (k: Field) => (e: { currentTarget: { value: string } }) => setF({ ...f, [k]: e.currentTarget.value });
  const badVersion = !versionOf(f.version);
  const answer = (yes: boolean) => {
    if (yes) write(fieldsOf(i), f);
    onClose();
  };
  return (
    <Ask title="About this sound" yes="Apply" disabled={!f.name.trim() || badVersion} onAnswer={answer}>
      <div class="formgrid">
        <Labelled label="Name">
          <input class="field" maxLength={32} value={f.name} autofocus {...WHOLE} onInput={put("name")} />
        </Labelled>
        <Labelled label="Kind">
          <Pick
            label="Kind"
            options={KINDS}
            value={f.helix_class as SoundClass}
            onPick={(c) => setF({ ...f, helix_class: c })}
          />
        </Labelled>
        <Labelled label="Description" wide>
          <textarea class="field" rows={2} value={f.description} onInput={put("description")} />
        </Labelled>
      </div>
      <More {...{ f, setF, put, badVersion }} />
    </Ask>
  );
}
interface MoreProps {
  f: Fields;
  setF: (f: Fields) => void;
  put: (k: Field) => (e: { currentTarget: { value: string } }) => void;
  badVersion: boolean;
}
/** What only matters to whoever gives the sound to others. */
// TRLC-LINKS: REQ-SND-703, REQ-SND-733
function More({ f, setF, put, badVersion }: MoreProps) {
  return (
    <details>
      <summary>For sharing: maker, version, tags, licence</summary>
      <div class="formgrid">
        {TEXTS.map(([k, label]) => (
          <Labelled key={k} label={label}>
            <input class="field" aria-invalid={k === "version" && badVersion} value={f[k]} onInput={put(k)} />
          </Labelled>
        ))}
        <Labelled label="Module name: stays the same in every version, so that presets find it" wide>
          <input class="field" value={f.helix_module} onInput={put("helix_module")} />
        </Labelled>
        <Labelled label="Room on the unit" wide>
          <Pick
            label="Room on the unit"
            options={SIZES}
            value={f.helix_size as SoundSize}
            onPick={(z) => setF({ ...f, helix_size: z })}
          />
        </Labelled>
      </div>
      {badVersion && <p class="hint badtext">A version has three numbers, such as 1.2.0.</p>}
    </details>
  );
}
