// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Connecting to a unit, and what the connected one says of itself.
import { useState } from "preact/hooks";
import { Ask } from "../../dialogs/dialog.tsx";
import type { Hello } from "../../lib/client.ts";
import { sizeText } from "../../lib/filesize.ts";
import { keyName } from "../../lib/ohx.ts";
import { isNative } from "../../lib/shell.ts";
import { webUsb } from "../../lib/transports.ts";
import { dialog, recall, remember } from "../../state/app.ts";
import { identity } from "../../state/identity.ts";
import {
  BRIDGE,
  cancelConnect,
  connect,
  disconnect,
  hello,
  items,
  type LinkKind,
  link,
  meter,
  unitPresets,
} from "../../state/unit.ts";
import { Icon, type IconName } from "../../ui/icons.tsx";
import { Bar, Note } from "../../ui/parts.tsx";
import { Drawing } from "./drawing.tsx";

// TRLC-LINKS: REQ-SND-734
export function Connection() {
  const { error } = link.value;
  return (
    <aside class="conn" aria-label="Connection">
      {hello.value && link.value.state === "on" ? <Connected h={hello.value} /> : <NotConnected />}
      {error && (
        <Note tone="bad" title="No connection">
          {error}
        </Note>
      )}
      <Ways />
      <Signature />
      <Work />
    </aside>
  );
}
// TRLC-LINKS: REQ-SND-734, REQ-SND-755
function NotConnected() {
  const { state, kind } = link.value;
  const waits = state === "connecting" && kind;
  const [title, text] = waits ? ["Connecting…", WAITING[waits]] : ["No unit is connected", "Choose how to reach one."];
  return (
    <section class="now">
      <Drawing on={false} />
      <h2 class="name">{title}</h2>
      <p class="hint">{text}</p>
      {waits && (
        <button class="btn" onClick={() => void cancelConnect()}>
          Cancel
        </button>
      )}
    </section>
  );
}
const WAITING: Record<LinkKind, string> = {
  practice: "The trial unit is being made ready.",
  usb: isNative()
    ? "Looking for the unit. If it does not answer, unplug the cable and plug it in again."
    : "Choose the unit in the window that the browser opens. If it does not answer, unplug the cable and plug it in again.",
  simulator: "The simulated unit starts slower than a real one; give it a minute.",
};
const ABOUT: Record<LinkKind, (h: Hello) => string> = {
  practice: () =>
    "A unit in this page’s memory. Everything works as on a real one, except that it makes no sound of its own.",
  simulator: (h) => `Simulated unit, firmware ${h.firmware}. It runs slower than real time.`,
  usb: (h) => `Firmware ${h.firmware}`,
};
// TRLC-LINKS: REQ-SND-733, REQ-SND-734
function Connected({ h }: { h: Hello }) {
  const kind = link.value.kind!;
  const presets = unitPresets.value.list.length;
  return (
    <section class="now">
      <Drawing on />
      <h2 class="name">{kind === "practice" ? "Trial unit" : h.device}</h2>
      <p class="hint">{ABOUT[kind](h)}</p>
      <Storage h={h} />
      <Loads />
      <p class="hint">
        {presets} {presets === 1 ? "preset" : "presets"} stored
      </p>
      <button class="btn" onClick={() => void disconnect().then(() => remember("link", "off"))}>
        Disconnect
      </button>
    </section>
  );
}
/** The unit tells how many items it holds and their sizes, not how much space is left. */
// TRLC-LINKS: REQ-SND-733
function Storage({ h }: { h: Hello }) {
  const n = items.value.length;
  const bytes = items.value.reduce((a, i) => a + i.size, 0);
  return (
    <div class="store">
      <div class="row">
        <span class="legend grow">Library of the unit</span>
        <span>
          {n} of {h.itemsMax} places
        </span>
      </div>
      <Bar done={n / h.itemsMax} />
      <p class="hint">{bytes ? `${sizeText(bytes)} in all` : "Nothing added yet"}</p>
    </div>
  );
}
// TRLC-LINKS: REQ-SND-733
function Loads() {
  const m = meter.value;
  if (!m) return null;
  return (
    <>
      <dl class="dspnow">
        {m.dsps.map((d, i) => (
          <div key={i}>
            <dt class="legend">DSP {i + 1}</dt>
            <dd>
              <Bar done={d.load / 1000} />
              {Math.round(d.load / 10)}%
            </dd>
          </div>
        ))}
      </dl>
      <p class="hint">
        How busy the two processors are now. The unit needs a part for itself; a sound in its library takes none until a
        preset uses it.
      </p>
    </>
  );
}
// TRLC-LINKS: REQ-SND-734, REQ-SND-754
function open(kind: LinkKind, url: string): void {
  if (kind === "simulator") remember("bridge", url);
  void connect(kind, url);
}
interface WayProps {
  icon: IconName;
  name: string;
  text: string;
  kind: LinkKind;
  disabled?: boolean;
  onPress: () => void;
}
// TRLC-LINKS: REQ-SND-734
function Way({ icon, name, text, kind, disabled, onPress }: WayProps) {
  const { state, kind: now } = link.value;
  return (
    <button class="way" aria-pressed={now === kind} disabled={disabled || state === "connecting"} onClick={onPress}>
      <Icon name={icon} />
      <span>
        <b>{name}</b>
        <small>{text}</small>
      </span>
    </button>
  );
}
/** Nobody has tried it: whoever goes on has read that. */
// TRLC-LINKS: REQ-SND-1001
function RealUnit({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <Ask title="Connect a real unit?" yes="Connect all the same" onAnswer={onAnswer}>
      <p>The studio was never tried on a real unit. It may damage it, and nobody can tell you that it does not.</p>
      <p>The trial unit in this page lets you try the same steps without a real unit.</p>
    </Ask>
  );
}
// TRLC-LINKS: REQ-SND-734
function Ways() {
  const [url, setUrl] = useState(recall("bridge") ?? BRIDGE);
  const usb = isNative() || webUsb() !== null;
  const [asked, setAsked] = useState(false);
  const answer = (yes: boolean) => {
    setAsked(false);
    if (yes) open("usb", url);
  };
  return (
    <section class="ways">
      <h3 class="legend">Connect to</h3>
      <Way
        icon="unit"
        name="Trial unit"
        text="In this page, always there"
        kind="practice"
        onPress={() => open("practice", url)}
      />
      <Way
        icon="link"
        name="Unit on USB"
        text={
          usb ? "Never tried on a real unit: it may damage it" : "This browser has no USB. Use Chrome, Edge or the app."
        }
        kind="usb"
        disabled={!usb}
        onPress={() => setAsked(true)}
      />
      {asked && <RealUnit onAnswer={answer} />}
      <Way
        icon="panel"
        name="Simulator"
        text="A unit that a developer runs on this computer, at this address"
        kind="simulator"
        onPress={() => open("simulator", url)}
      />
      <input
        class="field"
        aria-label="Address of the simulator"
        value={url}
        onInput={(e) => setUrl(e.currentTarget.value)}
      />
    </section>
  );
}
// TRLC-LINKS: REQ-SND-671
function Work() {
  return (
    <section class="ways">
      <h3 class="legend">Your work</h3>
      <button class="way" onClick={() => (dialog.value = "work")}>
        <Icon name="export" />
        <span>
          <b>Save or restore everything</b>
          <small>It lies only in this {isNative() ? "app" : "browser"} on this computer</small>
        </span>
      </button>
    </section>
  );
}
// TRLC-LINKS: REQ-SND-725
function Signature() {
  const { author, pub } = identity.value;
  return (
    <section class="ways">
      <h3 class="legend">Your signature</h3>
      <button class="way" onClick={() => (dialog.value = "keys")}>
        <Icon name="key" />
        <span>
          <b>{author || "No name yet"}</b>
          <small>{pub ? keyName(pub) : "Sounds are shared unsigned"}</small>
        </span>
      </button>
    </section>
  );
}
