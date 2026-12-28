// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Completion and hover text: the functions of the Faust libraries, and the controls of a panel.
import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  snippetCompletion,
} from "@codemirror/autocomplete";
import { type EditorView, hoverTooltip, type Tooltip } from "@codemirror/view";
import { type Fn, functions } from "../lib/faustfunctions.ts";

// TRLC-LINKS: REQ-SND-758
function card([name, use, text]: Fn): HTMLElement {
  const d = Object.assign(document.createElement("div"), { className: "fncard" });
  d.append(
    Object.assign(document.createElement("code"), { textContent: use || name }),
    Object.assign(document.createElement("p"), { textContent: text }),
  );
  return d;
}
const CONTROLS: [label: string, detail: string, text: string][] = [
  ["knob", "a control with a range", 'hslider("[${0}]${Name}[unit:${dB}]", ${0}, ${-20}, ${20}, ${0.1})'],
  ["knob, frequency", "logarithmic", 'hslider("[${0}]${Name}[unit:Hz][scale:log]", ${1000}, ${20}, ${20000}, ${1})'],
  ["menu", "a list of choices", "nentry(\"[${0}]${Name}[style:menu{'${One}':0;'${Two}':1}]\", 0, 0, 1, 1)"],
  ["switch", "on or off", 'checkbox("[${0}]${Name}")'],
  ["meter", "shown on the unit", 'hbargraph("[${9}]${Level}[unit:dB]", ${-60}, ${0})'],
  ["tempo", "written by the unit", 'nentry("tempo[hidden:1][unit:bpm]", 120, 20, 300, 0.1)'],
];
const SNIPPETS = CONTROLS.map(([label, detail, text]) => snippetCompletion(text, { label, detail, type: "keyword" }));
// TRLC-LINKS: REQ-SND-758
function option(f: Fn): Completion {
  return { label: f[0], type: "function", detail: f[1].length < 46 ? f[1] : undefined, info: () => card(f) };
}
// TRLC-LINKS: REQ-SND-758
async function complete(c: CompletionContext): Promise<CompletionResult | null> {
  const w = c.matchBefore(/[A-Za-z_]\w*(?:\.\w*)?/);
  if (!w && !c.explicit) return null;
  const all = [...(await functions()).values()].map(option);
  return { from: w?.from ?? c.pos, options: w?.text.includes(".") ? all : [...SNIPPETS, ...all], validFor: /^[\w.]*$/ };
}
// TRLC-LINKS: REQ-SND-758
async function explain(view: EditorView, pos: number): Promise<Tooltip | null> {
  const line = view.state.doc.lineAt(pos);
  const m = [...line.text.matchAll(/\b[a-z]{2}\.\w+/g)].find(
    (x) => pos >= line.from + x.index && pos <= line.from + x.index + x[0].length,
  );
  const f = m && (await functions()).get(m[0]);
  return f
    ? {
        pos: line.from + m.index,
        end: line.from + m.index + m[0].length,
        above: true,
        create: () => ({ dom: card(f) }),
      }
    : null;
}
export const faustHelp = [autocompletion({ override: [complete] }), hoverTooltip(explain)];
