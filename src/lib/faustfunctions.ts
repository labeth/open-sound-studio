// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The functions of the Faust libraries, with how each is used.

/** One documented function, from tools/build-index.mjs. */
export type Fn = [name: string, use: string, text: string];
let fns: Promise<Map<string, Fn>> | null = null;
// TRLC-LINKS: REQ-SND-758
async function load(): Promise<Map<string, Fn>> {
  const r = await fetch("library/functions.json");
  const l = r.ok ? ((await r.json()) as Fn[]) : [];
  return new Map(l.map((f) => [f[0], f]));
}
// TRLC-LINKS: REQ-SND-758
export function functions(): Promise<Map<string, Fn>> {
  return (fns ??= load());
}
/** Their names; none when the list cannot be had, for a mistake is mended without it, too. */
// TRLC-LINKS: REQ-SND-956
export function functionNames(): Promise<string[]> {
  return functions().then(
    (all) => [...all.keys()],
    () => [],
  );
}
