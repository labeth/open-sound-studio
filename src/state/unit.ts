// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The connected unit: the link, and what is on it.
import { computed, signal } from "@preact/signals";
import { Client, type Hello, type Transport } from "../lib/client.ts";
import { messageOf } from "../lib/diagnostics.ts";
import { type MockState, MockUnit } from "../lib/mockunit.ts";
import { NativeUsbTransport } from "../lib/nativeusb.ts";
import type { Meter, PresetName, RefusedFile, RemoteItem } from "../lib/records.ts";
import { isNative } from "../lib/shell.ts";
import { WebSocketTransport, WebUsbTransport, webUsb } from "../lib/transports.ts";
import { fail, notify, recall, remember } from "./app.ts";
import { db } from "./db.ts";

export type LinkKind = "practice" | "usb" | "simulator";
export interface Link {
  state: "off" | "connecting" | "on";
  kind: LinkKind | null;
  error: string | null;
}
const OFF: Link = { state: "off", kind: null, error: null };
const NOTHING = { current: 0, edited: false, list: [] as PresetName[] };
export const BRIDGE = "ws://127.0.0.1:8765/ohep";
const METER_MS = 250;

export const link = signal<Link>(OFF);
export const online = computed(() => link.value.state === "on");
export const practice = computed(() => link.value.kind === "practice");
export const hello = signal<Hello | null>(null);
export const items = signal<RemoteItem[]>([]);
export const unitPresets = signal(NOTHING);
/** Files on its drive that it does not use. */
export const refused = signal<RefusedFile[]>([]);
export const meter = signal<Meter | null>(null);
let client: Client | null = null;
/** The unit that has not answered yet. */
let waiting: Client | null = null;

// TRLC-LINKS: REQ-SND-734
export function unit(): Client {
  if (!client) throw new Error("No unit is connected.");
  return client;
}

// --- link ---
const SLOW = 60_000; // the simulated unit runs at a fraction of real time
const LINKS: Record<LinkKind, { timeout: number; open: (url: string) => Promise<Transport> }> = {
  practice: {
    timeout: 5000,
    open: async () =>
      new MockUnit(
        await db.get<MockState>("kv", "trial-unit"),
        (s) => void db.put("kv", "trial-unit", s).catch(fail),
      ).init(),
  },
  simulator: { timeout: SLOW, open: (url) => WebSocketTransport.connect(url) },
  usb: { timeout: 5000, open: () => (isNative() ? NativeUsbTransport.connect() : openWebUsb()) },
};
// TRLC-LINKS: REQ-SND-734
function openWebUsb(): Promise<Transport> {
  const usb = webUsb();
  if (!usb) throw new Error("This browser cannot open USB devices.");
  return WebUsbTransport.connect(usb);
}
/** The attempt that counts: what an older one brings later is closed. */
let attempt = 0;
/** Opens a link and greets the unit; null when the player went another way meanwhile. */
// TRLC-LINKS: REQ-SND-734, REQ-SND-740
async function greet(kind: LinkKind, url: string, mine: number): Promise<{ c: Client; h: Hello } | null> {
  const way = LINKS[kind];
  const c = new Client(await way.open(url), way.timeout);
  if (mine === attempt) {
    waiting = c;
    listen(c);
    const h = await c.hello();
    if (mine === attempt) return { c, h };
  }
  await c.close().catch(fail);
  return null;
}
// TRLC-LINKS: REQ-SND-734, REQ-SND-740
export async function connect(kind: LinkKind, url = BRIDGE): Promise<void> {
  const before = link.value.kind;
  await disconnect();
  const mine = ++attempt;
  link.value = { state: "connecting", kind, error: null };
  try {
    const met = await greet(kind, url, mine);
    if (!met) return;
    client = met.c;
    hello.value = met.h;
    await refresh();
    await met.c.subscribeMeters(METER_MS);
    link.value = { state: "on", kind, error: null };
    remember("link", kind === "practice" ? "practice" : "off");
  } catch (e) {
    if (mine === attempt) await failed(mine, e, before === "practice");
  }
}
/** Nothing came of the way to a real unit: the player has the trial unit again, with the reason. */
// TRLC-LINKS: REQ-SND-734, REQ-SND-1001
async function failed(mine: number, e: unknown, hadTrial: boolean): Promise<void> {
  const none = isNoneChosen(e);
  await giveUp(mine, none ? NONE_CHOSEN : messageOf(e));
  if (!none || !hadTrial) return;
  await connect("practice");
  notify("No unit was chosen, so the trial unit is connected again. If yours was not in the list, check the cable.");
}
const NONE_CHOSEN = "No unit was chosen in the window of the browser. If yours was not in its list, check the cable.";
/** The link of a failed attempt is closed before it is forgotten: while it is open the next one cannot use the unit. */
// TRLC-LINKS: REQ-SND-734
async function giveUp(mine: number, error: string | null): Promise<void> {
  await waiting?.close().catch(() => {}); // it may have gone by itself
  if (mine === attempt) lost(error);
}
/** The player does not want to wait. */
// TRLC-LINKS: REQ-SND-781
export async function cancelConnect(): Promise<void> {
  const c = waiting;
  attempt++;
  lost(null);
  await c?.close().catch(fail);
}
/** The trial unit is there from the start: everything can be tried before there is a unit. */
// TRLC-LINKS: REQ-SND-734, REQ-SND-798
export async function connectAtStart(): Promise<void> {
  if (link.value === OFF && recall("link") !== "off") await connect("practice"); // OFF: nobody has chosen one yet
}
/** The browser's list of devices was closed. */
// TRLC-LINKS: REQ-SND-734, REQ-SND-1001
function isNoneChosen(e: unknown): boolean {
  return e instanceof DOMException && e.name === "NotFoundError";
}
// TRLC-LINKS: REQ-SND-733, REQ-SND-734
function listen(c: Client): void {
  c.onMeter = (m) => (meter.value = m);
  c.onLibraryChanged = () => c === client && void refresh().catch(fail); // before that connect() reads it anyway
  c.onTrouble = (t) => notify(t.message, { tone: "bad" });
  c.onDisconnect = () => c === client && lost("The unit was disconnected. Check the cable and connect again.");
}
// TRLC-LINKS: REQ-SND-734
function lost(error: string | null): void {
  client = waiting = hello.value = meter.value = null;
  items.value = [];
  refused.value = [];
  unitPresets.value = NOTHING;
  link.value = { ...OFF, error };
}
// TRLC-LINKS: REQ-SND-734
export async function disconnect(): Promise<void> {
  const c = client;
  lost(null);
  await c?.close().catch(fail);
}
// TRLC-LINKS: REQ-SND-733
export async function refresh(): Promise<void> {
  const c = unit();
  items.value = await c.library();
  refused.value = await c.refused();
  unitPresets.value = await c.presets();
}
