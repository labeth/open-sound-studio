// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Nothing is open: begin a new sound, or go on with an own one.

import { CLASSES, type SoundClass } from "../../lib/ohx.ts";
import { fail, go } from "../../state/app.ts";
import { openAndPlay, openDraft } from "../../state/doc.ts";
import { type Draft, drafts, removeDraft } from "../../state/draft.ts";
import { type Sound, sounds } from "../../state/library.ts";
import { CLASS_NAME, Icon, type IconName } from "../../ui/icons.tsx";
import { IconButton } from "../../ui/parts.tsx";
import { Print } from "../../ui/print.tsx";
import { begin, writeOne } from "../../workshop/begin.ts";
import { learn } from "../../workshop/course.ts";
import { COURSES } from "../../workshop/courses.ts";

interface Way {
  icon: IconName;
  name: string;
  says: string;
  run: () => unknown;
}
const WAYS: Way[] = [
  {
    icon: "amp",
    name: "Change the sound of my guitar",
    says: "Your guitar goes in, something new comes out. Begins with a warm, rough sound.",
    run: () => begin("start-guitar", "drive"),
  },
  {
    icon: "keys",
    name: "An instrument for the keys",
    says: "You press a key and it makes a tone. Begins with a warm tone.",
    run: () => begin("start-keys", "synth"),
  },
];
/** Small sounds that are written to be read, with a part for each thing that they do. */
const SEEN: { icon: SoundClass; what: string; name: string; says: string }[] = [
  { icon: "drive", what: "seen-fuzz", name: "Buzzing fuzz", says: "Too strong, and cut off flat" },
  { icon: "delay", what: "seen-echo", name: "Fading echoes", says: "What comes out goes in again" },
  { icon: "eq", what: "seen-wah", name: "Wah that follows your hand", says: "Opens the harder you play" },
  { icon: "modulation", what: "seen-tremble", name: "Trembling amplifier", says: "A slow wave turns the volume" },
  { icon: "keys", what: "seen-organ", name: "Small organ", says: "Three plain tones for a key" },
  { icon: "synth", what: "seen-strings", name: "Slow strings", says: "Two tones that beat, in a room" },
];
// TRLC-LINKS: REQ-SND-959
function Learn() {
  return (
    <section>
      <h3 class="name">Or build one step by step</h3>
      <ul class="seen">
        {COURSES.map((c) => (
          <li key={c.what}>
            <button data-cls={c.icon} onClick={() => void learn(c).catch(fail)}>
              <Icon name={c.icon} />
              <b>{c.name}</b>
              <span>{c.says}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
// TRLC-LINKS: REQ-SND-950
function Seen() {
  return (
    <section>
      <h3 class="name">Or open a sound and see how it is made</h3>
      <ul class="seen">
        {SEEN.map((s) => (
          <li key={s.what}>
            <button data-cls={s.icon} onClick={() => void begin(s.what, s.icon).catch(fail)}>
              <Icon name={s.icon} />
              <b>{s.name}</b>
              <span>{s.says}</span>
            </button>
          </li>
        ))}
      </ul>
      <p class="hint">
        Every sound of the library can be opened, too: choose one there and press “Edit a copy”.{" "}
        <button class="btn quiet" onClick={() => go("library")}>
          To the library
        </button>
      </p>
    </section>
  );
}
/** The first step for somebody who has never made a sound. */
// TRLC-LINKS: REQ-SND-950
function Ways() {
  return (
    <section>
      <h2 class="name big">What do you want to make?</h2>
      <p class="lede">It plays at once. You see what it is made of, hear every part of it, and change it by ear.</p>
      <ul class="beginnings">
        {WAYS.map((w) => (
          <li key={w.name}>
            <button onClick={() => void Promise.resolve(w.run()).catch(fail)}>
              <Icon name={w.icon} />
              <b>{w.name}</b>
              <span>{w.says}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
// TRLC-LINKS: REQ-SND-703, REQ-SND-721, REQ-SND-795
export function Start() {
  const mine = sounds.value.filter((s) => s.origin === "mine");
  return (
    <div class="start">
      <Ways />
      <Learn />
      <Seen />
      {drafts.value.length > 0 && (
        <section>
          <h3 class="name">Not stored yet</h3>
          <p class="hint">
            Texts from windows that were closed, or that did not compile. They are only in this browser.
          </p>
          <ul class="leftlist">
            {drafts.value.map((d) => (
              <Left key={d.key} d={d} />
            ))}
          </ul>
        </section>
      )}
      {mine.length > 0 && (
        <section>
          <h3 class="name">My sounds</h3>
          <ul class="minelist">
            {mine.map((s) => (
              <Mine key={s.id} s={s} />
            ))}
          </ul>
        </section>
      )}
      <details>
        <summary>Begin with a sound of a certain kind (for those who write code)</summary>
        <ul class="kinds">
          {CLASSES.map((c) => (
            <li key={c}>
              <button data-cls={c} onClick={() => void writeOne(c).catch(fail)}>
                <Icon name={c} />
                <b>{CLASS_NAME[c]}</b>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-795
function Left({ d }: { d: Draft }) {
  return (
    <li>
      <button onClick={() => void openDraft(d).catch(fail)}>
        <b class="cut">{d.title}</b>
        <span class="hint">{new Date(d.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
      </button>
      <IconButton
        icon="trash"
        label={`Delete the text of ${d.title}`}
        quiet
        onClick={() => void removeDraft(d).catch(fail)}
      />
    </li>
  );
}
// TRLC-LINKS: REQ-SND-721
function Mine({ s }: { s: Sound }) {
  return (
    <li data-cls={s.info.cls}>
      <button onClick={() => void openAndPlay(s).catch(fail)}>
        <Icon name={s.info.cls} />
        <b class="cut">{s.info.title}</b>
        <Print print={s.print} id={s.id} />
        <span class="hint">{new Date(s.modified).toLocaleDateString()}</span>
      </button>
    </li>
  );
}
