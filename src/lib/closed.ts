// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A worker of the studio asks for nothing but files of the studio. A sound may name a library by an address, and Faust
// would ask for it at once: whoever made the sound would learn that somebody opened it, and what came back would be
// in no text that the player can read. The page's own rule (startworker.ts) says the same, but not in every browser.

let wanted: string | null = null;
/** Stands in for the only way that Faust has to the network. */
class Closed {
  // TRLC-LINKS: REQ-SND-694
  open(_method: string, url: string): never {
    wanted ??= url;
    throw new Error(url); // (Faust takes that for a file that is not there)
  }
}
/** What else reaches an address, or starts something that could. */
const WAYS = ["WebSocket", "WebSocketStream", "EventSource", "WebTransport", "Worker", "SharedWorker", "importScripts"];
const HOME = import.meta.url.replace(/(\w:\/\/[^/]*\/).*/s, "$1");
const load = globalThis.fetch;
// TRLC-LINKS: REQ-SND-694
async function ownFiles(what: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(what instanceof Request ? what.url : what, import.meta.url).href;
  return url.startsWith(HOME) ? load(url, init) : Response.error();
}
/** Before a worker takes its first message. */
// TRLC-LINKS: REQ-SND-694
export function closeNetwork(): void {
  const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value });
  for (const way of WAYS) put(way, undefined);
  put("XMLHttpRequest", Closed);
  put("fetch", ownFiles);
}
/** What to tell the player if the sound wanted something from an address since this was asked last, else null. */
// TRLC-LINKS: REQ-SND-694
export function refusedAddress(): string | null {
  const url = wanted;
  wanted = null;
  return (
    url &&
    `This sound wants a library from the network, and no sound gets that: ${url}. Use one that comes with the studio, or put its text into the sound.`
  );
}
