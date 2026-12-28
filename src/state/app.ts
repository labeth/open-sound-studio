// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// What the whole page shares: place, theme, notices, dialogs, small settings.
import { computed, effect, signal } from "@preact/signals";
import { messageOf } from "../lib/diagnostics.ts";

export const PLACES = ["library", "create", "presets", "practice", "unit"] as const;
export type Place = (typeof PLACES)[number];
// TRLC-LINKS: REQ-SND-753
function fromHash(): Place {
  return PLACES.find((p) => location.hash.startsWith(`#/${p}`)) ?? "library";
}
export const place = signal<Place>(fromHash());
addEventListener("hashchange", () => (place.value = fromHash()));
// TRLC-LINKS: REQ-SND-753
export function go(p: Place): void {
  location.hash = `/${p}`;
}

// --- small settings ---
/** A private window may refuse storage: the setting then lasts for this visit. */
// TRLC-LINKS: REQ-SND-754
export function recall(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
// TRLC-LINKS: REQ-SND-754
export function remember(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    // see recall
  }
}

// --- theme ---
export type Theme = "night" | "day" | "system";
const THEMES: readonly Theme[] = ["night", "day", "system"];
export const theme = signal<Theme>(THEMES.find((t) => t === recall("theme")) ?? "system");
const dark = matchMedia("(prefers-color-scheme: dark)");
const system = signal<"night" | "day">(dark.matches ? "night" : "day");
dark.addEventListener("change", (e) => (system.value = e.matches ? "night" : "day"));
export const shownTheme = computed(() => (theme.value === "system" ? system.value : theme.value));
effect(() => {
  document.documentElement.dataset.theme = shownTheme.value;
  remember("theme", theme.value);
});

// --- notices ---
export interface Notice {
  id: number;
  text: string;
  tone: "info" | "bad";
  action?: { label: string; run: () => void };
}
export const notices = signal<Notice[]>([]);
const SHORT = 4000;
const LONG = 8000;
const SHOWN = 3;
let nextNotice = 0;
/** Its number, for whoever takes it back. */
// TRLC-LINKS: REQ-SND-755
export function notify(text: string, opt: Partial<Pick<Notice, "tone" | "action">> = {}): number {
  const n: Notice = { tone: "info", ...opt, id: ++nextNotice, text };
  notices.value = [...notices.value.slice(1 - SHOWN), n];
  setTimeout(() => dismiss(n.id), n.tone === "bad" || n.action ? LONG : SHORT);
  return n.id;
}
// TRLC-LINKS: REQ-SND-755
export function dismiss(id: number): void {
  notices.value = notices.value.filter((n) => n.id !== id);
}
/** Tells what went wrong; stopping something on purpose is not an error. */
// TRLC-LINKS: REQ-SND-755
export function fail(e: unknown, before = ""): void {
  if (e instanceof DOMException && e.name === "AbortError") return;
  notify(`${before} ${messageOf(e)}`.trim(), { tone: "bad" });
}

/** Which dialog is open. */
export const dialog = signal<null | "keys" | "help" | "template" | "about" | "work">(null);
// TRLC-LINKS: REQ-SND-755
export function closeDialog(): void {
  dialog.value = null;
}
