// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Our own drawings, 16 x 16, one stroke weight. The class icons draw what the class does to a signal.
import type { SoundClass } from "../lib/ohx.ts";

const P = {
  drive: "M1 8h1.5C3 4 3.5 4 4 4h2.5C7 4 7.5 6 8 8s1 4 1.5 4H12c.5 0 1 0 1.5-4H15",
  amp: "M1.5 4h13v8.5h-13zM1.5 7.5h13M4 5.8h.01M6.5 5.8h.01M9 5.8h.01M12 5.8h.01",
  cab: "M2 2h12v12H2zM8 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM8 8.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z",
  dynamics: "M2 14 8 7.5l6-2.5M2 2v12h12",
  eq: "M1 11h3c2 0 2.2-7 4-7s2 7 4 7h3",
  modulation: "M1 8c1.2-5 2.3-5 3.5 0s2.3 5 3.5 0 2.3-5 3.5 0 2.3 5 3.5 0M1 13.5h14",
  delay: "M2 2v12M6 5v9M10 8v6M14 11v3",
  reverb: "M2 8h.01M5 5a4.5 4.5 0 0 1 0 6M8 3.5a7 7 0 0 1 0 9M11 2a9.5 9.5 0 0 1 0 12",
  pitch: "M1.5 13H5V9h3.5V5.5H12V2h2.5M11 10.5l1.8 2 1.8-2M12.8 12.5v-5",
  synth: "M1 12 5.5 4v8L10 4v8l4.5-8v8",
  keys: "M1.5 3h13v10h-13zM6 3v6M10 3v6M5 3h2v5H5zM9 3h2v5H9z",
  drums: "M2 6c0-3 12-3 12 0s-12 3-12 0v5.5c0 3 12 3 12 0V6M12 1 8.5 5",
  utility: "M3.5 2v12M8 2v12M12.5 2v12M2 5h3M6.5 10.5h3M11 6.5h3",
  midi: "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM4.5 8h.01M5.5 5.5h.01M8 4.5h.01M10.5 5.5h.01M11.5 8h.01",
  play: "M4.5 2.5v11l9-5.5z",
  stop: "M3.5 3.5h9v9h-9z",
  pause: "M4 3h2.5v10H4zM9.5 3H12v10H9.5z",
  star: "M8 1.8l1.9 4 4.3.5-3.2 3 .9 4.3L8 11.5l-3.9 2.1.9-4.3-3.2-3 4.3-.5z",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.7 10.7 14 14",
  plus: "M8 3v10M3 8h10",
  close: "M4 4l8 8M12 4l-8 8",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  down: "M4 6.5 8 10.5l4-4",
  up: "M4 9.5 8 5.5l4 4",
  left: "M9.5 4 5.5 8l4 4",
  right: "M6.5 4l4 4-4 4",
  check: "M3 8.5 6.5 12 13 4.5",
  warn: "M8 2 1.5 13.5h13zM8 6.5V10M8 11.8h.01",
  undo: "M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6M5.5 3.5l-3 3 3 3",
  redo: "M13 6.5H6.5a3.5 3.5 0 0 0 0 7H10M10.5 3.5l3 3-3 3",
  sun: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1.1 1.1M11.9 11.9 13 13M3 13l1.1-1.1M11.9 4.1 13 3",
  moon: "M13.5 9.8A6 6 0 0 1 6.2 2.5a6 6 0 1 0 7.3 7.3z",
  key: "M5 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 8.5h7M12.5 8.5V11",
  unit: "M1 5.5h14v7H1zM4 10h.01M8 10h.01M12 10h.01M5 5.5v-2h6v2",
  volume: "M2 6v4h2.5L8 13V3L4.5 6zM10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9",
  trash: "M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4",
  copy: "M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3",
  import: "M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 11v2.5h11V11",
  export: "M8 10V2M4.5 5.5 8 2l3.5 3.5M2.5 11v2.5h11V11",
  edit: "M10.5 3 13 5.5 5.5 13H3v-2.5z",
  pedal: "M2.5 13.5 13.5 9M2.5 13.5h11V9",
  help: "M5.5 6a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2.9-1.2 1.8M8 12.8h.01",
  panel: "M1.5 3h13v10h-13zM4.5 8a1.3 1.3 0 1 0 0-.01M9.5 8a1.3 1.3 0 1 0 0-.01",
  link: "M5.5 2v4M10.5 2v4M4 6h8v2.5a4 4 0 0 1-8 0zM8 12.5V15",
} as const;
export type IconName = keyof typeof P;
const SOLID = new Set<IconName>(["play", "stop", "pause"]);

// TRLC-LINKS: REQ-SND-753
export function Icon({ name, fill, label }: { name: IconName; fill?: boolean; label?: string }) {
  const solid = fill || SOLID.has(name);
  const spoken = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true };
  return (
    <svg class={`icn ${solid ? "solid" : ""}`} viewBox="0 0 16 16" {...spoken}>
      <path d={P[name]} />
    </svg>
  );
}

export const CLASS_NAME: Record<SoundClass, string> = {
  drive: "Drive",
  amp: "Amp",
  cab: "Cabinet",
  dynamics: "Dynamics",
  eq: "EQ and filter",
  modulation: "Modulation",
  delay: "Delay",
  reverb: "Reverb",
  pitch: "Pitch",
  synth: "Synth",
  keys: "Keys",
  drums: "Drums",
  utility: "Utility",
  midi: "MIDI",
};
// TRLC-LINKS: REQ-SND-718
export function ClassMark({ cls, text }: { cls: SoundClass; text?: boolean }) {
  return (
    <span class="clsmark" data-cls={cls}>
      <Icon name={cls} label={text ? undefined : CLASS_NAME[cls]} />
      {text && CLASS_NAME[cls]}
    </span>
  );
}
