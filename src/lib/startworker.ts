// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The one way to start a worker of the studio.

const texts = new Map<string, string>();
/**
 * In Chromium a worker that is made from a text of the page is under the rule of the page for what it may load
 * (index.html). One that is made from a file is under none but that of the server, and a server for plain files gives
 * none. WebKit has no such rule in either: there only what the worker takes away from itself holds (closed.ts).
 */
// TRLC-LINKS: REQ-SND-694
export function startWorker(file: string): Worker {
  const url = new URL(file, globalThis.location?.href ?? import.meta.url).href;
  const text =
    texts.get(url) ?? URL.createObjectURL(new Blob([`import ${JSON.stringify(url)};`], { type: "text/javascript" }));
  texts.set(url, text);
  return new Worker(text, { type: "module" });
}
