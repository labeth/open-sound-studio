// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// The listener in a worker: looking at a strum takes some hundredths of a second, which must not stop the screen.

import { closeNetwork } from "../closed.ts";
import { type Ask, Listener, type Told } from "./listener.ts";
import weights from "./strokes.json";
import { earOf } from "./strum.ts";

export type ToListener = { m: "port"; port: MessagePort } | Ask;
const listener = new Listener(earOf(weights), (t: Told) => postMessage(t));
closeNetwork();
self.onmessage = ({ data }: MessageEvent<ToListener>) => {
  if (data.m !== "port") return listener.ask(data);
  data.port.onmessage = (e) => listener.take(e.data);
};
