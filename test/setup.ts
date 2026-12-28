// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Node has no page: the state modules only need these things of it.
import { vi } from "vitest";
import { fakeIndexedDB } from "./fakestore.ts";

vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("addEventListener", () => {});
vi.stubGlobal("document", { documentElement: { dataset: {} } });
const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  // TRLC-LINKS: REQ-SND-794
  get length() {
    return kept.size;
  },
  key: (i: number) => [...kept.keys()][i] ?? null,
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
} satisfies Omit<Storage, "clear">);
vi.stubGlobal("indexedDB", fakeIndexedDB);
vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {} }));
