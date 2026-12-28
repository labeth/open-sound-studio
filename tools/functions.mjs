// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The documented functions of the Faust libraries, for completion and hover text in the editor.
import { LIBRARIES } from "../src/lib/faustmodule.ts";

const LONGEST = 260;
const ENTRY = /^\/\/-{3,}\s*`\((\w+)\.\)([\w]+)`[-\s]*\n((?:\/\/.*\n|\n(?=\/\/(?: |$)))+)/gm;
/** The first paragraph: up to the next heading or rule. */
// TRLC-LINKS: REQ-SND-758
function summary(lines) {
  const stop = lines.findIndex((l) => /^(?:#### |-{5,})/.test(l));
  const text = lines
    .slice(0, stop < 0 ? 4 : stop)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 3)}…` : text;
}
/** The first line of the first example, which is a block or a line between backquotes. */
// TRLC-LINKS: REQ-SND-758
const usage = (lines) => {
  const text = lines.join("\n");
  const block = /```(?:faust)?\n([\s\S]*?)```/.exec(text) ?? /^\*? *`([^`\n]*\([^`\n]*)`$/m.exec(text);
  return block?.[1].trim().split("\n")[0] ?? "";
};
/** [name with prefix, use, text] for every function that a library documents. */
// TRLC-LINKS: REQ-SND-758
export function documented(library) {
  return [...library.matchAll(ENTRY)].map(([, prefix, name, comment]) => {
    const lines = comment.split("\n").map((l) => l.replace(/^\/\/ ?/, ""));
    return [`${prefix}.${name}`, usage(lines), summary(lines)];
  });
}
// TRLC-LINKS: REQ-SND-758
export function allFunctions({ module: { FS } }) {
  const libs = FS.readdir(LIBRARIES).filter((n) => n.endsWith(".lib"));
  return libs.flatMap((f) => documented(FS.readFile(`${LIBRARIES}/${f}`, { encoding: "utf8" })));
}
