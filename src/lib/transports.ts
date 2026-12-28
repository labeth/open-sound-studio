// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Links of the web page to a unit (docs/editor-protocol.md §2): WebUSB, and a WebSocket to the
// simulator bridge.
import type { Transport } from "./client.ts";

/** The editor interface of our firmware: vendor class, one bulk endpoint each way. */
const EDITOR = { classCode: 0xff, subclassCode: 0x48, protocolCode: 0x01 };
const MAX_FRAME = 65536;

// The parts of WebUSB that are used here; TypeScript's DOM library does not have them.
interface UsbAlternate {
  interfaceClass: number;
  interfaceSubclass: number;
  interfaceProtocol: number;
  endpoints: UsbEnd[];
}
interface UsbEnd {
  endpointNumber: number;
  direction: "in" | "out";
  packetSize: number;
}
/** The endpoints of the editor interface. */
interface Ends {
  in: UsbEnd;
  out: UsbEnd;
}
interface UsbDevice {
  configuration: { interfaces: { interfaceNumber: number; alternates: UsbAlternate[] }[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  clearHalt(direction: "in" | "out", endpoint: number): Promise<void>;
  transferIn(endpoint: number, length: number): Promise<{ status: string; data?: DataView }>;
  transferOut(endpoint: number, data: Uint8Array): Promise<{ status: string }>;
}
export interface Usb extends EventTarget {
  requestDevice(o: { filters: (typeof EDITOR)[] }): Promise<UsbDevice>;
}
// TRLC-LINKS: REQ-SND-738
export function webUsb(): Usb | null {
  return (navigator as Navigator & { usb?: Usb }).usb ?? null;
}

/** One frame per bulk transfer. */
export class WebUsbTransport implements Transport {
  readonly name = "USB";
  onFrame: (f: Uint8Array) => void = () => {};
  onClose: () => void = () => {};
  private readonly dev: UsbDevice;
  private readonly ends: Ends;
  private open = true;

  // TRLC-LINKS: REQ-SND-738
  private constructor(dev: UsbDevice, ends: Ends) {
    this.dev = dev;
    this.ends = ends;
  }
  // TRLC-LINKS: REQ-SND-738
  static async connect(usb: Usb): Promise<WebUsbTransport> {
    const dev = await usb.requestDevice({ filters: [EDITOR] });
    await dev.open();
    if (!dev.configuration) await dev.selectConfiguration(1);
    const { interfaceNumber, ends } = editorOf(dev);
    await dev.claimInterface(interfaceNumber);
    const t = new WebUsbTransport(dev, ends);
    usb.addEventListener("disconnect", (e) => {
      if ((e as Event & { device: UsbDevice }).device === dev) t.closed();
    });
    void t.readAll();
    return t;
  }
  // TRLC-LINKS: REQ-SND-734
  private closed(): void {
    if (this.open) this.onClose();
    this.open = false;
  }
  // TRLC-LINKS: REQ-SND-734, REQ-SND-738
  private async readAll(): Promise<void> {
    try {
      while (this.open) await this.readOnce();
    } catch {
      this.closed();
    }
  }
  /** One transfer from the unit: a frame, or a stall to clear. */
  // TRLC-LINKS: REQ-SND-738
  private async readOnce(): Promise<void> {
    const { status, data } = await this.dev.transferIn(this.ends.in.endpointNumber, MAX_FRAME);
    if (status === "stall") await this.dev.clearHalt("in", this.ends.in.endpointNumber);
    else if (data?.byteLength) this.onFrame(new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice());
  }
  /** An empty packet ends a frame that fills its last packet. */
  // TRLC-LINKS: REQ-SND-738
  async send(frame: Uint8Array): Promise<void> {
    await this.put(frame);
    if (frame.length % this.ends.out.packetSize === 0) await this.put(new Uint8Array());
  }
  // TRLC-LINKS: REQ-SND-738
  private async put(data: Uint8Array): Promise<void> {
    const r = await this.dev.transferOut(this.ends.out.endpointNumber, data);
    if (r.status !== "ok") throw new Error(`The USB transfer failed (${r.status}).`);
  }
  // TRLC-LINKS: REQ-SND-734
  async close(): Promise<void> {
    this.closed();
    await this.dev.close();
  }
}
/** The editor interface, which is known by its class and never by its number. */
// TRLC-LINKS: REQ-SND-738
function editorOf(dev: UsbDevice): { interfaceNumber: number; ends: Ends } {
  for (const { interfaceNumber, alternates } of dev.configuration?.interfaces ?? []) {
    const l = alternates.find(isEditor)?.endpoints ?? [];
    const [to, from] = [l.find((e) => e.direction === "out"), l.find((e) => e.direction === "in")];
    if (to && from) return { interfaceNumber, ends: { in: from, out: to } };
  }
  throw new Error("This device has no editor interface.");
}
// TRLC-LINKS: REQ-SND-738
function isEditor(a: UsbAlternate): boolean {
  return (
    [a.interfaceClass, a.interfaceSubclass, a.interfaceProtocol].join() ===
    [EDITOR.classCode, EDITOR.subclassCode, EDITOR.protocolCode].join()
  );
}

/** The page may reach no other computer: its security policy says so to the browser. */
const HERE = ["127.0.0.1", "localhost"];
// TRLC-LINKS: REQ-SND-693, REQ-SND-738
function isHere(url: string): boolean {
  return URL.canParse(url) && HERE.includes(new URL(url).hostname);
}
/** One binary message per frame (simulator bridge). */
export class WebSocketTransport implements Transport {
  readonly name = "Simulator";
  onFrame: (f: Uint8Array) => void = () => {};
  onClose: () => void = () => {};
  private readonly ws: WebSocket;

  // TRLC-LINKS: REQ-SND-738
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (e: MessageEvent<ArrayBuffer>) => this.onFrame(new Uint8Array(e.data));
    ws.onclose = () => this.onClose();
  }
  // TRLC-LINKS: REQ-SND-738
  static connect(url: string): Promise<WebSocketTransport> {
    if (!isHere(url))
      return Promise.reject(new Error("The bridge has to run on this computer, at 127.0.0.1 or localhost."));
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => resolve(new WebSocketTransport(ws));
      // (for an address that WebKit does not go to it says the one and never the other)
      ws.onclose = ws.onerror = () => reject(new Error(`Nothing answers at ${url}. Start the simulator bridge first.`));
    });
  }
  // TRLC-LINKS: REQ-SND-738
  async send(frame: Uint8Array): Promise<void> {
    this.ws.send(frame as BufferSource);
  }
  // TRLC-LINKS: REQ-SND-734
  async close(): Promise<void> {
    this.ws.close();
  }
}
