// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { describe, expect, test } from "vitest";
import { fitPresets, presetsText, readPresets, readUi } from "../src/lib/moduletext.ts";
import { parts } from "./helpers.ts";

const bytes = (x: unknown) => new TextEncoder().encode(typeof x === "string" ? x : JSON.stringify(x));
const { ui, params } = parts;
const item = ui.pages[0].items[0];
const withItem = (x: object) => ({ ...ui, pages: [{ title: "Main", items: [{ ...item, ...x }] }] });
describe("the control panel of a file", () => {
  // TRLC-LINKS: REQ-SND-724
  function isTakenAsItWasWritten(): void {
    expect(readUi(bytes(ui), 1)).toEqual(ui);
  }
  test("is taken as it was written", isTakenAsItWasWritten);
  // TRLC-LINKS: REQ-SND-724
  function withIsRefused(_: string, x: unknown): void {
    expect(() => readUi(bytes(x), 1)).toThrow(/not valid/);
  }
  test.each([
    ["no JSON", "{"],
    ["a list", []],
    ["another version", { ...ui, v: 2 }],
    ["no name", { ...ui, name: 1 }],
    ["no pages", { ...ui, pages: {} }],
    ["a page without items", { ...ui, pages: [{ title: "x" }] }],
    ["an unknown widget", withItem({ widget: "dial" })],
    ["a label that is no text", withItem({ label: 3 })],
    ["a number past the parameters", withItem({ p: 1 })],
    ["a negative number", withItem({ p: -1 })],
    ["a number with a fraction", withItem({ p: 0.5 })],
    ["a fifth meter", withItem({ widget: "meter", p: 4 })],
    ["choices without values", withItem({ choices: [["A"]] })],
    ["an empty list of choices", withItem({ choices: [] })],
  ])("with %s is refused", withIsRefused);
});
describe("the presets of a file", () => {
  const of = { module: "org.a", params };
  const file = (presets: unknown, x: object = {}) => bytes({ v: 1, module: "org.a", presets, ...x });
  // TRLC-LINKS: REQ-SND-723, REQ-SND-724
  function areReadAsTheyWereWritten(): void {
    expect(readPresets(bytes(presetsText("org.a", parts.presets)), of)).toEqual(parts.presets);
    expect(presetsText("org.a", [])).toBeNull();
    expect(readPresets(undefined, of)).toEqual([]);
  }
  test("are read as they were written", areReadAsTheyWereWritten);
  // TRLC-LINKS: REQ-SND-724
  function withAreRefused(_: string, b: Uint8Array): void {
    expect(() => readPresets(b, of)).toThrow(/not valid/);
  }
  test.each([
    ["another version", file([], { v: 2 })],
    ["the name of another module", file([], { module: "org.b" })],
    ["a preset without a name", file([{ name: "", params: {} }])],
    ["a preset without values", file([{ name: "a" }])],
    ["an unknown control", file([{ name: "a", params: { Nope: 1 } }])],
    ["a value out of range", file([{ name: "a", params: { Time: 5000 } }])],
    ["a value that is no number", file([{ name: "a", params: { Time: "90" } }])],
  ])("with %s are refused", withAreRefused);
  // TRLC-LINKS: REQ-SND-727
  function followTheControlsOfAnEditedSource(): void {
    expect(fitPresets([{ name: "a", params: { Time: 5000, Gone: 1 } }], params)).toEqual([
      { name: "a", params: { Time: 1000 } },
    ]);
  }
  test("follow the controls of an edited source", followTheControlsOfAnEditedSource);
});
// TRLC-LINKS: REQ-SND-970
function moreSettingsThanTheUnitListsAreRefused(): void {
  const of = { module: "org.a", params: parts.params };
  const some = (n: number, name: string) =>
    new TextEncoder().encode(
      JSON.stringify({ v: 1, module: "org.a", presets: Array.from({ length: n }, () => ({ name, params: {} })) }),
    );
  expect(readPresets(some(128, "a"), of)).toHaveLength(128);
  expect(() => readPresets(some(129, "a"), of)).toThrow(
    "This sound has 129 ready-made settings; a sound can have 128.",
  );
  expect(() => readPresets(some(1, "a".repeat(24576)), of)).toThrow(
    /has \d+ bytes of ready-made settings; a sound can have 24576/,
  );
}
// TRLC-LINKS: REQ-SND-970
function aLongerUserInterfaceIsRefused(): void {
  const long = (n: number) => bytes(JSON.stringify(ui) + " ".repeat(n - bytes(ui).length));
  expect(readUi(long(24576), 1)).toEqual(ui);
  expect(() => readUi(long(24577), 1)).toThrow("This sound has 24577 bytes of user interface; a sound can have 24576.");
}
test("a longer user interface than the unit reads is refused", aLongerUserInterfaceIsRefused);
test("more ready-made settings than the unit lists are refused", moreSettingsThanTheUnitListsAreRefused);
