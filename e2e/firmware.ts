// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The unit's own application on this computer (unit/), behind the page's connection to a simulator.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { createInterface, type Interface } from "node:readline";
import { expect, type Page } from "@playwright/test";
import { Client, type Transport } from "../src/lib/client.ts";
import { decodeFrame } from "../src/lib/protocol.ts";
import { open } from "./helpers.ts";

const CARGO = ["--release", "--quiet", "--manifest-path", "unit/Cargo.toml"];
/** Built once; the first time takes a minute. */
// TRLC-LINKS: REQ-SND-766
export function buildUnit(): void {
  execFileSync("cargo", ["build", ...CARGO], { stdio: "inherit" });
}
/** A cable: which requests it loses, of which it loses the answer, and how long the studio waits. */
export interface Line {
  loses: (type: number) => boolean;
  silences: (type: number) => boolean;
  timeout: number;
}
const WHOLE: Line = { loses: () => false, silences: () => false, timeout: 60_000 };
export class FirmwareUnit {
  private readonly program: ChildProcess;
  private readonly lines: Interface;
  /** Commands wait for the one before. */
  private last: Promise<unknown> = Promise.resolve();
  // TRLC-LINKS: REQ-SND-766
  constructor() {
    this.program = spawn("cargo", ["run", ...CARGO], { stdio: ["pipe", "pipe", "inherit"] });
    this.lines = createInterface(this.program.stdout!);
  }
  /** What the program says to a command. */
  // TRLC-LINKS: REQ-SND-766
  private ask(command: string): Promise<string[]> {
    const answer = this.last.then(() => this.exchange(command));
    this.last = answer.catch(() => {});
    return answer;
  }
  // TRLC-LINKS: REQ-SND-766
  private async exchange(command: string): Promise<string[]> {
    if (!this.program.stdin!.writable) return []; // the page still asks while the test ends
    return new Promise((resolve) => {
      const said: string[] = [];
      const take = (line: string) => {
        if (line !== "ok") return void said.push(line);
        this.lines.off("line", take);
        resolve(said);
      };
      this.lines.on("line", take);
      this.program.stdin!.write(`${command}\n`);
    });
  }
  /** What the unit sends back for a frame. */
  // TRLC-LINKS: REQ-SND-766
  async frames(sent: Uint8Array): Promise<Buffer[]> {
    const lines = await this.ask(`frame ${Buffer.from(sent).toString("hex")}`);
    return lines.map((l) => Buffer.from(l.split(" ")[1], "hex"));
  }
  /** The studio's client for this unit, without the page. `line` may lose what goes over it. */
  // TRLC-LINKS: REQ-SND-766
  async client(line: Line = WHOLE): Promise<Client> {
    const pipe: Transport = {
      name: "Unit",
      send: async (f) => {
        const { type } = decodeFrame(f);
        if (line.loses(type)) return;
        const answers = await this.frames(f);
        if (!line.silences(type)) for (const x of answers) pipe.onFrame(x);
      },
      onFrame: () => {},
      onClose: () => {},
      close: async () => this.close(),
    };
    const c = new Client(pipe, line.timeout);
    await c.hello();
    return c;
  }
  /** Opens the unit page and connects it to this unit as if to a simulator. */
  // TRLC-LINKS: REQ-SND-738, REQ-SND-766
  async connect(page: Page): Promise<void> {
    await page.routeWebSocket(/\/ohep$/, (socket) =>
      socket.onMessage(async (m) => {
        for (const f of await this.frames(Buffer.from(m))) socket.send(f);
      }),
    );
    await open(page, "unit");
    await page.getByRole("button", { name: /^Simulator/ }).click();
    await expect(page.getByText("Simulated unit, firmware on a computer")).toBeVisible();
  }
  /** The value a control of a sound gets when a pedal stands at 0..1. */
  // TRLC-LINKS: REQ-SND-746
  async pedal(n: 1 | 2, at: number): Promise<{ param: number; value: number }[]> {
    return (await this.ask(`pedal ${n} ${at}`)).map((l) => {
      const [, param, value] = l.split(" ").map(Number);
      return { param, value };
    });
  }
  // TRLC-LINKS: REQ-SND-766
  close(): void {
    this.program.stdin!.end();
  }
}
