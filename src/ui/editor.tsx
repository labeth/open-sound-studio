// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The code editor: Faust, C, and the panel description of a C sound, with errors in place.
import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import {
  bracketMatching,
  codeFolding,
  foldEffect,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { lintGutter, type Diagnostic as Mark, setDiagnostics } from "@codemirror/lint";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension, type Line, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { fileOf, withFile } from "../lib/bundle.ts";
import type { Diagnostic } from "../lib/diagnostics.ts";
import { doc, edit, save } from "../state/doc.ts";
import { said } from "../state/docbuild.ts";
import { picturing } from "../workshop/state.ts";
import { fresh } from "../workshop/taken.ts";
import type { Place } from "../workshop/tree.ts";
import { faustHelp } from "./completion.ts";
import { faust, look } from "./faustlang.ts";

export type FileKind = "faust" | "c" | "ui";
const KINDS: Record<FileKind, { name: string; support: () => Extension }> = {
  faust: { name: "Faust source", support: () => [faust, faustHelp] },
  c: { name: "C source", support: () => cpp() },
  ui: { name: "Control panel description", support: () => cpp() },
};
// TRLC-LINKS: REQ-SND-721
function saveKey(): boolean {
  void save();
  return true;
}
const flash = StateEffect.define<{ from: number; to: number }>();
/** Lines that were just written by a press in the picture are marked for a moment. */
const flashes = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (now, tr) => {
    const e = tr.effects.find((x) => x.is(flash));
    if (!e) return now.map(tr.changes);
    const lines: number[] = [];
    for (let at = e.value.from; at <= e.value.to; at = tr.state.doc.lineAt(at).to + 1)
      lines.push(tr.state.doc.lineAt(at).from);
    return Decoration.set(lines.map((at) => Decoration.line({ class: "cm-fresh" }).range(at)));
  },
  provide: (f) => EditorView.decorations.from(f),
});
const COMMON: Extension = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightActiveLine(),
  history(),
  drawSelection(),
  EditorView.lineWrapping,
  codeFolding({ placeholderText: "Its name, author and licence …" }),
  flashes,
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  search({ top: true }),
  highlightSelectionMatches(),
  indentUnit.of("  "),
  syntaxHighlighting(look),
  lintGutter(),
  keymap.of([
    { key: "Mod-s", preventDefault: true, run: saveKey },
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...completionKeymap,
    indentWithTab,
  ]),
];

/** The word that the message names, when it is on that line; else from the column, or the whole line. */
// TRLC-LINKS: REQ-SND-702
export function rangeOf(l: Pick<Line, "from" | "to" | "text">, d: Diagnostic): { from: number; to: number } {
  const word = /(?:symbol|variable|identifier) : (\w+)/.exec(d.message)?.[1];
  const at = word ? l.text.search(new RegExp(`\\b${word}\\b`)) : -1;
  if (at >= 0) return { from: l.from + at, to: l.from + at + word!.length };
  const col = d.col > 0 ? d.col - 1 : l.text.length - l.text.trimStart().length;
  return { from: Math.min(l.to, l.from + col), to: l.to };
}
// TRLC-LINKS: REQ-SND-702
function marks(s: EditorState, list: Diagnostic[]): Mark[] {
  const placed = list.filter((d) => d.line > 0 && d.line <= s.doc.lines);
  return placed.map((d) => ({ ...rangeOf(s.doc.line(d.line), d), severity: d.severity, message: d.message }));
}
// TRLC-LINKS: REQ-SND-701
function read(kind: FileKind, file: string): string {
  const { ui, source } = doc.value!;
  return kind === "ui" ? (ui ?? "") : fileOf(source, file);
}
// TRLC-LINKS: REQ-SND-701
function write(kind: FileKind, file: string, text: string): void {
  edit(kind === "ui" ? { ui: text } : { source: withFile(doc.value!.source, file, text) });
}
/** Where the cursor is, whenever the player moves it. */
// TRLC-LINKS: REQ-SND-966
export const cursor = signal(0);
// TRLC-LINKS: REQ-SND-701, REQ-SND-966
function opened(kind: FileKind, file: string): EditorState {
  const { name, support } = KINDS[kind];
  const typed = EditorView.updateListener.of((u) => {
    if (u.docChanged) write(kind, file, u.state.doc.toString());
    if (u.selectionSet && u.view.hasFocus) cursor.value = u.state.selection.main.head;
  });
  const attributes = EditorView.contentAttributes.of({ "aria-label": name, spellcheck: "false", tabindex: "0" });
  return EditorState.create({ doc: read(kind, file), extensions: [COMMON, support(), typed, attributes] });
}
const ABOUT = /^\s*(?:import\s*\(|declare\s)/;
/** Folds the lines about the sound, so that beside the picture the first thing to see is a part. */
// TRLC-LINKS: REQ-SND-952
function foldAbout(v: EditorView): void {
  const { doc: text } = v.state;
  let n = 0;
  while (n < text.lines && ABOUT.test(text.line(n + 1).text)) n++;
  if (n > 1) v.dispatch({ effects: foldEffect.of({ from: 0, to: text.line(n).to }) });
}
/** Who types goes on seeing the line, also when what is said under the code takes some of its room. */
// TRLC-LINKS: REQ-SND-701, REQ-SND-956
function keepsLine(v: EditorView): ResizeObserver {
  const watch = new ResizeObserver(() => {
    if (v.hasFocus) v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head) });
  });
  watch.observe(v.dom);
  return watch;
}
/** Shows the lines that have just been written, and colours them for a moment. */
// TRLC-LINKS: REQ-SND-954
function pointAt(v: EditorView, at: Place | null): void {
  if (!at || at.to > v.state.doc.length) return;
  v.dispatch({ effects: [flash.of(at), EditorView.scrollIntoView(at.from, { y: "center" })] });
}
// TRLC-LINKS: REQ-SND-701
export function Editor({ kind, file }: { kind: FileKind; file: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const { id, load } = doc.value!;
  const list = said.value.filter((d) => (d.file ?? "") === file && kind !== "ui");
  // A new load replaces the text; typing does not come back through here.
  useEffect(() => {
    const v = new EditorView({ parent: host.current!, state: opened(kind, file) });
    if (kind === "faust" && picturing.value) foldAbout(v);
    view.current = v;
    const watch = keepsLine(v);
    return () => {
      watch.disconnect();
      v.destroy();
    };
  }, [id, load, kind, file]);
  useEffect(() => {
    const v = view.current!;
    v.dispatch(setDiagnostics(v.state, marks(v.state, list)));
  }, [said.value, load, kind, file]);
  const at = kind === "faust" && !file ? fresh.value : null;
  useEffect(() => pointAt(view.current!, at), [at?.from, at?.to, load]);
  return <div class="editor" ref={host} />;
}
// TRLC-LINKS: REQ-SND-702, REQ-SND-966
function openView(): EditorView | null {
  const content = document.querySelector<HTMLElement>(".cm-content");
  return content && EditorView.findFromDOM(content);
}
/** Marks a part of the text, and brings it into view. */
// TRLC-LINKS: REQ-SND-966
export function markText(from: number, to: number): void {
  const v = openView();
  if (!v || to > v.state.doc.length) return;
  v.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: "center" }) });
}
/** Put the cursor on a line. */
// TRLC-LINKS: REQ-SND-702
export function toLine(n: number): void {
  const v = openView();
  if (!v || n > v.state.doc.lines) return;
  const { from } = v.state.doc.line(n);
  v.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: "center" }) });
  v.focus();
}
