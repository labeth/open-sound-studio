// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The native app's USB link (nusb behind the app's commands): one frame per message.
import type { Transport } from "./client.ts";
import { command } from "./shell.ts";

export class NativeUsbTransport implements Transport {
  readonly name = "USB";
  onFrame: (f: Uint8Array) => void = () => {};
  onClose: () => void = () => {};

  // TRLC-LINKS: REQ-SND-752
  static async connect(): Promise<NativeUsbTransport> {
    const t = new NativeUsbTransport();
    await command<void, { frame?: number[]; closed?: boolean }>("usb_open", {}, (m) => t.message(m));
    return t;
  }
  // TRLC-LINKS: REQ-SND-734, REQ-SND-752
  private message(m: { frame?: number[]; closed?: boolean }): void {
    if (m.frame) this.onFrame(Uint8Array.from(m.frame));
    if (m.closed) this.onClose();
  }
  // TRLC-LINKS: REQ-SND-752
  async send(frame: Uint8Array): Promise<void> {
    await command("usb_send", { frame: [...frame] });
  }
  // TRLC-LINKS: REQ-SND-734, REQ-SND-752
  async close(): Promise<void> {
    await command("usb_close");
    this.onClose();
  }
}
