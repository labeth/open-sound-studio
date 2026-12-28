// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// What a page draws, as a tree that a test can read without a browser.
import type { ComponentChildren, VNode } from "preact";

type Props = Record<string, unknown> & { children?: ComponentChildren };
export interface Drawn {
  type: string;
  props: Props;
  inside: Drawn[];
  text: string;
}
/** The elements that a component without a state of its own draws. */
// TRLC-LINKS: REQ-SND-904
export function drawn(node: ComponentChildren): Drawn[] {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (typeof node === "string" || typeof node === "number")
    return [{ type: "text", props: {}, inside: [], text: `${node}` }];
  if (!node || typeof node !== "object") return [];
  const { type, props } = node as VNode<Props>;
  if (typeof type === "function") return drawn((type as (p: Props) => ComponentChildren)(props));
  const inside = drawn(props.children);
  return [{ type: `${type}`, props, inside, text: inside.map((d) => d.text).join("") }];
}
// TRLC-LINKS: REQ-SND-904
export function withClass(all: Drawn[], name: string): Drawn[] {
  return all.flatMap((d) => [
    ...(`${d.props.class ?? ""}`.split(" ").includes(name) ? [d] : []),
    ...withClass(d.inside, name),
  ]);
}
