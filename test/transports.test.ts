// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The links to a unit, with a browser's USB and WebSocket made here.
import { afterEach, describe, expect, test, vi } from "vitest";
import { type Usb, WebSocketTransport, WebUsbTransport } from "../src/lib/transports.ts";

const ends = (o: number, i: number) => [
  { endpointNumber: i, direction: "in", packetSize: 512 },
  { endpointNumber: o, direction: "out", packetSize: 512 },
];
const face = (interfaceNumber: number, protocol: number, endpoints = ends(5, 6)) => ({
  interfaceNumber,
  alternates: [{ interfaceClass: 0xff, interfaceSubclass: 0x48, interfaceProtocol: protocol, endpoints }],
});
type Answer = { status: string; data?: DataView };

/** A device of which the test gives each answer to a read. */
class Device {
  configuration: { interfaces: ReturnType<typeof face>[] } | null = null;
  interfaces = [face(3, 2, ends(1, 2)), face(4, 1)];
  readonly calls: unknown[][] = [];
  private give: ((a: Answer | Error) => void)[] = [];
  // TRLC-LINKS: REQ-SND-738
  private done(...call: unknown[]): Promise<void> {
    this.calls.push(call);
    return Promise.resolve();
  }
  open = () => this.done("open");
  close = () => this.done("close");
  selectConfiguration = (n: number) => {
    this.configuration = { interfaces: this.interfaces };
    return this.done("configuration", n);
  };
  claimInterface = (n: number) => this.done("claim", n);
  clearHalt = (d: string, n: number) => this.done("clear", d, n);
  sent = vi.fn(async (_end: number, _data: Uint8Array) => ({ status: "ok" }));
  transferOut = (end: number, data: Uint8Array) => this.sent(end, data);
  transferIn = (end: number, _length: number) =>
    new Promise<Answer>((ok, no) => {
      this.calls.push(["read", end]);
      this.give.push((a) => (a instanceof Error ? no(a) : ok(a)));
    });
  /** Answers the read that waits. */
  // TRLC-LINKS: REQ-SND-738
  async answer(a: Answer | Error): Promise<void> {
    await vi.waitFor(() => expect(this.give).not.toHaveLength(0));
    this.give.shift()!(a);
    await Promise.resolve();
  }
}
// TRLC-LINKS: REQ-SND-738
async function plugged(dev = new Device()) {
  const asked = vi.fn(async (_: unknown) => dev);
  const usb = Object.assign(new EventTarget(), { requestDevice: asked }) as unknown as Usb;
  const t = await WebUsbTransport.connect(usb);
  const [onFrame, onClose] = [vi.fn(), vi.fn()];
  Object.assign(t, { onFrame, onClose });
  const unplug = (device: unknown) => usb.dispatchEvent(Object.assign(new Event("disconnect"), { device }));
  return { dev, asked, t, onFrame, onClose, unplug };
}
const bytes = (...b: number[]): Answer => ({ status: "ok", data: new DataView(Uint8Array.from(b).buffer) });

describe("a unit on USB", () => {
  // TRLC-LINKS: REQ-SND-738
  async function isFoundByItsClass(): Promise<void> {
    const { dev, asked } = await plugged();
    expect(asked).toHaveBeenCalledWith({ filters: [{ classCode: 0xff, subclassCode: 0x48, protocolCode: 1 }] });
    expect(dev.calls).toEqual([["open"], ["configuration", 1], ["claim", 4], ["read", 6]]);
  }
  test("is found by its class, whatever its numbers are", isFoundByItsClass);
  // TRLC-LINKS: REQ-SND-738
  async function keepsTheConfigurationItHas(): Promise<void> {
    const dev = new Device();
    dev.configuration = { interfaces: dev.interfaces };
    await plugged(dev);
    expect(dev.calls).not.toContainEqual(["configuration", 1]);
  }
  test("keeps the configuration that it has", keepsTheConfigurationItHas);
  // TRLC-LINKS: REQ-SND-738
  async function withoutTheInterfaceIsRefused(): Promise<void> {
    const dev = new Device();
    dev.interfaces = [face(3, 2)];
    await expect(plugged(dev)).rejects.toThrow("This device has no editor interface.");
  }
  test("without the interface is refused", withoutTheInterfaceIsRefused);
  // TRLC-LINKS: REQ-SND-738
  async function givesEachTransferAsAFrame(): Promise<void> {
    const { dev, onFrame } = await plugged();
    await dev.answer(bytes(1, 2));
    await dev.answer(bytes());
    await dev.answer(bytes(3));
    await vi.waitFor(() => expect(onFrame.mock.calls).toEqual([[Uint8Array.from([1, 2])], [Uint8Array.from([3])]]));
  }
  test("gives each transfer as a frame", givesEachTransferAsAFrame);
  // TRLC-LINKS: REQ-SND-738
  async function goesOnAfterAStall(): Promise<void> {
    const { dev, onFrame, onClose } = await plugged();
    await dev.answer({ status: "stall" });
    await dev.answer(bytes(7));
    await vi.waitFor(() => expect(onFrame).toHaveBeenCalledWith(Uint8Array.from([7])));
    expect(dev.calls).toContainEqual(["clear", "in", 6]);
    expect(onClose).not.toHaveBeenCalled();
  }
  test("goes on after a stall", goesOnAfterAStall);
  // TRLC-LINKS: REQ-SND-734
  async function isLostOnlyWhenItIsPulledItself(): Promise<void> {
    const { dev, onClose, unplug } = await plugged();
    unplug(new Device());
    expect(onClose).not.toHaveBeenCalled();
    unplug(dev);
    await dev.answer(new Error("gone"));
    expect(onClose).toHaveBeenCalledOnce();
  }
  test("is lost only when it is pulled itself, and once", isLostOnlyWhenItIsPulledItself);
  // TRLC-LINKS: REQ-SND-734
  async function isLostWhenItCannotBeRead(): Promise<void> {
    const { dev, onClose } = await plugged();
    await dev.answer(new Error("gone"));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  }
  test("is lost when it cannot be read", isLostWhenItCannotBeRead);
  // TRLC-LINKS: REQ-SND-738
  async function getsAnEmptyPacketAfterAFullOne(length: number, packets: number[]): Promise<void> {
    const { dev, t } = await plugged();
    await t.send(new Uint8Array(length));
    expect(dev.sent.mock.calls.map(([end, data]) => [end, data.length])).toEqual(packets.map((n) => [5, n]));
  }
  test.each([
    [20, [20]],
    [512, [512, 0]],
    [1024, [1024, 0]],
    [1025, [1025]],
  ])("gets a frame of %i bytes as transfers of %j", getsAnEmptyPacketAfterAFullOne);
  // TRLC-LINKS: REQ-SND-738
  async function thatTakesNothingIsAnError(): Promise<void> {
    const { dev, t } = await plugged();
    dev.sent.mockResolvedValue({ status: "stall" });
    await expect(t.send(new Uint8Array(20))).rejects.toThrow("The USB transfer failed (stall).");
  }
  test("that takes nothing is an error", thatTakesNothingIsAnError);
  // TRLC-LINKS: REQ-SND-734
  async function isGivenBack(): Promise<void> {
    const { dev, t, onClose } = await plugged();
    await t.close();
    expect(dev.calls.at(-1)).toEqual(["close"]);
    expect(onClose).toHaveBeenCalledOnce();
  }
  test("is given back at the end", isGivenBack);
});

let socket: Socket;
class Socket {
  binaryType = "";
  onopen = () => {};
  onclose = () => {};
  onerror = () => {};
  onmessage = (_: { data: ArrayBuffer }) => {};
  send = vi.fn();
  close = vi.fn(() => this.onclose());
  readonly url: string;
  // TRLC-LINKS: REQ-SND-738
  constructor(url: string) {
    this.url = url;
    socket = this;
  }
}
describe("a simulated unit", () => {
  afterEach(() => void vi.unstubAllGlobals());
  // TRLC-LINKS: REQ-SND-738
  function dial(): Promise<WebSocketTransport> {
    vi.stubGlobal("WebSocket", Socket);
    return WebSocketTransport.connect("ws://127.0.0.1:8765/ohep");
  }
  // TRLC-LINKS: REQ-SND-734, REQ-SND-738
  async function talksInBinaryMessages(): Promise<void> {
    const wait = dial();
    socket.onopen();
    const t = await wait;
    const [onFrame, onClose] = [vi.fn(), vi.fn()];
    Object.assign(t, { onFrame, onClose });
    socket.onmessage({ data: Uint8Array.from([1, 2]).buffer });
    await t.send(Uint8Array.from([3]));
    expect([socket.url, socket.binaryType]).toEqual(["ws://127.0.0.1:8765/ohep", "arraybuffer"]);
    expect(onFrame).toHaveBeenCalledExactlyOnceWith(Uint8Array.from([1, 2]));
    expect(socket.send).toHaveBeenCalledExactlyOnceWith(Uint8Array.from([3]));
    await t.close();
    expect(onClose).toHaveBeenCalledOnce();
  }
  test("talks in binary messages", talksInBinaryMessages);
  // TRLC-LINKS: REQ-SND-734
  async function thatIsNotThereIsNamed(): Promise<void> {
    const wait = dial();
    socket.onclose();
    await expect(wait).rejects.toThrow(
      "Nothing answers at ws://127.0.0.1:8765/ohep. Start the simulator bridge first.",
    );
  }
  test("that is not there is named", thatIsNotThereIsNamed);
  // TRLC-LINKS: REQ-SND-734
  async function thatTheBrowserRefusesIsNamed(): Promise<void> {
    const wait = dial();
    socket.onerror();
    await expect(wait).rejects.toThrow("Nothing answers at ws://127.0.0.1:8765/ohep.");
  }
  test("that the browser does not go to is named too", thatTheBrowserRefusesIsNamed);
  // TRLC-LINKS: REQ-SND-693
  async function onAnotherComputerIsRefused(url: string): Promise<void> {
    vi.stubGlobal("WebSocket", Socket);
    await expect(WebSocketTransport.connect(url)).rejects.toThrow("The bridge has to run on this computer");
  }
  test.each(["ws://elsewhere.example/ohep", "ws://127.0.0.1.elsewhere.example", "no address"])(
    "at %s is refused",
    onAnotherComputerIsRefused,
  );
});
