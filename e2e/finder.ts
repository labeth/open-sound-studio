// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Finds the controls and texts of the page. These functions run in the page, which gets their text: they
// can use each other and the words below, and nothing else from outside.
import type { Sight } from "./look.ts";

const CONTROL =
  "a[href],button,input,select,option,textarea,summary,[role=slider],[role=switch],[role=radio],[role=menuitem],[role=separator],[role=grid],.snd,[data-note],.cm-content";
const PLACE =
  "dialog,aside,section[aria-label],nav,[role=group],[role=radiogroup],[role=region],[role=menu],header.top,footer.listen,.whyquiet,.notices,.strip,.plate,.slotpick";
const SIGN = ".note,.notice,.flag,.hint,.empty,.warntext,.badtext,.size,[role=status]";
const BY_TYPE: Record<string, string> = {
  range: "slider",
  checkbox: "checkbox",
  radio: "radio",
  number: "number",
  search: "search",
};
const PLAIN: Record<string, string> = {
  A: "link",
  SELECT: "menu",
  OPTION: "option",
  TEXTAREA: "text",
  SUMMARY: "summary",
};
const LABELS: Record<string, string> = {
  strip: "Controls",
  rig: "Preset",
  top: "Top",
  listen: "Listen bar",
  notices: "Notices",
  plate: "Chosen sound",
  slotpick: "Slot",
};

// TRLC-LINKS: REQ-SND-776
function tidy(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}
/** The text as it is read: with a space between boxes, and without what is hidden. */
// TRLC-LINKS: REQ-SND-776
function raw(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? "";
  if (!(n instanceof Element) || !n.checkVisibility()) return "";
  const gap = getComputedStyle(n).display === "inline" ? "" : " ";
  return `${gap}${[...n.childNodes].map(raw).join("")}${gap}`;
}
// TRLC-LINKS: REQ-SND-776
function kindOf(e: Element): string {
  if (e instanceof HTMLInputElement) return BY_TYPE[e.type] ?? "text";
  const special = e.matches("[data-note]") ? "key" : PLAIN[e.tagName];
  return e.getAttribute("role") ?? special ?? "button";
}
// TRLC-LINKS: REQ-SND-776
function labelOf(e: Element): string {
  const l = e.closest("label");
  return tidy((l?.querySelector(".legend") ?? l)?.textContent);
}
/** A kit has some drums twice: the second key of a name has a number. */
// TRLC-LINKS: REQ-SND-776
function noteName(e: Element): string {
  const name = tidy(raw(e));
  const same = [...e.parentElement!.children].filter((x) => tidy(raw(x)) === name).indexOf(e);
  return same ? `${name} (${same + 1})` : name;
}
// TRLC-LINKS: REQ-SND-776
function nameOf(e: Element): string {
  const own = e.getAttribute("aria-label");
  if (own) return tidy(own);
  if (e.matches(".snd")) return tidy(e.querySelector("b")?.textContent);
  if (e instanceof HTMLOptionElement) return `${nameOf(e.closest("select")!)}: ${tidy(e.textContent)}`;
  if (e.matches("[data-note]")) return noteName(e);
  if (e.matches("input,select,textarea")) return labelOf(e);
  return tidy(raw(e));
}
/** Where a control is; those of a sound are in "Controls", whatever the sound calls their group. */
// TRLC-LINKS: REQ-SND-776
function placeOf(e: Element): string {
  const p = e.parentElement!.closest(PLACE);
  if (!p) return "Page";
  const known = Object.keys(LABELS).find((c) => p.classList.contains(c));
  return known ? LABELS[known] : tidy(p.getAttribute("aria-label")) || "Menu";
}
// TRLC-LINKS: REQ-SND-776
function fieldValue(e: Element): string {
  if (e instanceof HTMLSelectElement) return tidy(e.selectedOptions[0]?.textContent);
  if (e instanceof HTMLOptionElement) return e.selected ? "chosen" : "";
  const { type, checked, value } = e as HTMLInputElement;
  const tick = checked ? "on" : "off";
  return ["checkbox", "radio"].includes(type) ? tick : value;
}
/** The place of a row in the list, and its signs. */
// TRLC-LINKS: REQ-SND-776
function signsOf(e: Element): string[] {
  const place = [...document.querySelectorAll(".snd")].indexOf(e) + 1;
  return [`#${place}`, ...[...e.querySelectorAll(".flag,.state,.rowsize")].map((x) => tidy(raw(x)))];
}
// TRLC-LINKS: REQ-SND-776
function contentOf(e: Element): string[] {
  if (e.matches(".snd")) return signsOf(e);
  if (e.matches(".cm-content")) return [tidy(raw(e))];
  return e.matches("input,select,textarea,option") ? [fieldValue(e)] : [];
}
// TRLC-LINKS: REQ-SND-776
function stateOf(e: Element): string[] {
  const is = (a: string, words: Record<string, string>) => words[e.getAttribute(`aria-${a}`) ?? ""] ?? "";
  return [
    ...contentOf(e),
    is("pressed", { true: "pressed", false: "not pressed" }),
    is("checked", { true: "on", false: "off" }),
    is("selected", { true: "selected" }),
    is("expanded", { true: "open", false: "closed" }),
    is("current", { true: "here", page: "here" }),
    e.getAttribute("aria-valuetext") ?? e.getAttribute("aria-valuenow") ?? "",
    e.matches(":disabled") ? "disabled" : "",
  ].filter(Boolean);
}
// TRLC-LINKS: REQ-SND-776
function seen(e: Element): boolean {
  const shown = e instanceof HTMLOptionElement ? e.closest("select")! : e;
  return shown.checkVisibility({ visibilityProperty: true, opacityProperty: true });
}
/** Behind a window nothing can be used. */
// TRLC-LINKS: REQ-SND-776
function controls(): Element[] {
  const open = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document;
  const all = [...open.querySelectorAll(CONTROL)].filter(seen);
  return all.filter((e) => kindOf(e) !== "key" || tidy(e.textContent));
}
// TRLC-LINKS: REQ-SND-776
function keyOf(e: Element): string {
  return tidy(`${placeOf(e)} / ${kindOf(e)} ${nameOf(e)}`);
}
// TRLC-LINKS: REQ-SND-776
function speaks(e: Element): boolean {
  const own = [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && tidy(n.textContent));
  return own && !e.closest(`${CONTROL},.cm-editor,style,script,svg,label:has(input,select)`) && seen(e);
}
/** Elements with a text of their own, each once and outermost first. */
// TRLC-LINKS: REQ-SND-776
function speaking(): Element[] {
  const all = new Set([...document.querySelectorAll("body *")].filter(speaks));
  const inside = (e: Element | null): boolean => !!e && (all.has(e) || inside(e.parentElement));
  return [...all].filter((e) => !inside(e.parentElement));
}
/** All of it. */
// TRLC-LINKS: REQ-SND-776
function look(): Sight {
  const said = speaking().map((e) => ({ e, text: tidy(raw(e)) }));
  const tells = said.filter(({ e, text }) => /\d/.test(text) || e.closest(SIGN));
  return {
    controls: controls().map((e) => ({ key: keyOf(e), state: stateOf(e) })),
    texts: said.map(({ text }) => text),
    telling: tells.map(({ text }) => text),
  };
}
// TRLC-LINKS: REQ-SND-776
function find(key: string): Element[] {
  return controls().filter((e) => keyOf(e) === key);
}

const WORDS = { CONTROL, PLACE, SIGN, BY_TYPE, PLAIN, LABELS };
const FUNCTIONS = [
  tidy,
  raw,
  kindOf,
  labelOf,
  noteName,
  nameOf,
  placeOf,
  fieldValue,
  signsOf,
  contentOf,
  stateOf,
  seen,
  controls,
  keyOf,
  speaks,
  speaking,
  look,
  find,
];
/** A script that puts the finder into a page. */
export const FINDER = `{
const { ${Object.keys(WORDS).join(", ")} } = ${JSON.stringify(WORDS)};
${FUNCTIONS.join("\n")}
globalThis.finder = { look, find, controls, keyOf };
}`;
