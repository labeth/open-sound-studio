// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
const LIT = [0, 2, 7];
/** A floor unit in outline: screen, knobs, twelve switches, pedal. */
// TRLC-LINKS: REQ-SND-734
export function Drawing({ on }: { on: boolean }) {
  return (
    <svg class={`unitdraw ${on ? "on" : ""}`} viewBox="0 0 240 118" aria-hidden="true">
      <path d="M8 14h224l3 90H5z" />
      <path d="M190 34h36l2 62h-40z" />
      <rect class="scr" x="62" y="20" width="74" height="33" rx="1.5" />
      {Array.from({ length: 6 }, (_, i) => (
        <circle key={i} cx={66 + i * 13.2} cy="60" r="3" />
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} class={on && LIT.includes(i) ? "lit" : ""} cx={24 + (i % 6) * 29} cy={i < 6 ? 76 : 94} r="5" />
      ))}
    </svg>
  );
}
