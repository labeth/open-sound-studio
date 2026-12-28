// ENGMODEL-OWNER-UNIT: FU-SND-WORKSHOP
// "Make this one part": which neighbours, what it is called, and what can be turned on it.
import { useState } from "preact/hooks";
import { fail } from "../../state/app.ts";
import { titleOf } from "../comment.ts";
import { standing } from "../keep.ts";
import { choicesIn, MOST_CHOICES, makesOne } from "../makeone.ts";
import type { Stand } from "../rows.ts";
import { filesOf } from "../sharedfiles.ts";
import { definitions, program } from "../state.ts";
import type { Definition, Tree } from "../tree.ts";
import { take } from "../trial.ts";
import { compiledWith } from "../weigh.ts";

// TRLC-LINKS: REQ-SND-987
function nameOf(x: Tree): string {
  const { text } = program.value!;
  return x.t === "name" ? titleOf(x.text, { text, definitions: definitions.value }) : text.slice(x.from, x.to);
}
// TRLC-LINKS: REQ-SND-987
export function MakeOne({ stand, outer, close }: { stand: Stand; outer: Definition; close: () => void }) {
  const [[from, to], setRange] = useState([stand.at, Math.min(stand.at + 1, stand.row.length - 1)]);
  const [title, setTitle] = useState("");
  const choices = choicesIn(stand.row.slice(from, to + 1), program.value!, definitions.value);
  // (as many as fit are chosen, until the player says otherwise)
  const [said, setSaid] = useState<Record<string, boolean>>({});
  const chosen = new Set(choices.filter((c, n) => said[c.id] ?? n < MOST_CHOICES).map((c) => c.id));
  // the parts stay neighbours: a press outside makes the row longer, one inside ends it there
  const press = (n: number) =>
    setRange(n < from ? [n, to] : n > to ? [from, n] : n === from ? [Math.min(n + 1, to), to] : [from, n - 1]);
  const flip = (id: string) => setSaid({ ...said, [id]: !chosen.has(id) });
  const make = async () => {
    const names = stand.row
      .slice(from, to + 1)
      .map(nameOf)
      .join(", ");
    const m = { title: title.trim(), says: `Made of: ${names}.`, from, to, chosen };
    const files = await filesOf(program.value!.text);
    const way = makesOne({ program: program.value!, outer, stand, files, values: standing() }, m);
    // (nothing is said to be taken before it works)
    await compiledWith(way.changes);
    take(way);
    close();
  };
  return (
    <form
      class="makeone"
      aria-label="Make one part"
      onSubmit={(e) => {
        e.preventDefault();
        make().catch((e) => fail(e, "These parts cannot be made into one."));
      }}
    >
      <fieldset class="words">
        <legend>Which parts: press one to add it or to leave it out</legend>
        {stand.row.map((x, n) => (
          <button key={n} type="button" class="btn" aria-pressed={n >= from && n <= to} onClick={() => press(n)}>
            {nameOf(x)}
          </button>
        ))}
      </fieldset>
      <label>
        <span>What is it called?</span>
        <input class="field" required maxLength={24} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      <fieldset>
        <legend>What can be turned on it</legend>
        {choices.map((c) => (
          <label key={c.id} class="check">
            <input type="checkbox" checked={chosen.has(c.id)} onChange={() => flip(c.id)} />
            {c.name} <span class="hint">{c.of}</span>
          </label>
        ))}
      </fieldset>
      {chosen.size > MOST_CHOICES && <p class="hint">Choose at most {MOST_CHOICES}, so that it stays easy to use.</p>}
      <div class="row">
        <button class="btn main" disabled={!title.trim() || chosen.size > MOST_CHOICES}>
          Make it one part
        </button>
        <button type="button" class="btn" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
