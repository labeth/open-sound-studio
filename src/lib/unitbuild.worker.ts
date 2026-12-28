// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Runs the unit builder: it works for seconds, so it must not do so on the page.
import { closeNetwork, refusedAddress } from "./closed.ts";
import { messageOf } from "./diagnostics.ts";
import type { BuildJob, BuildReply, BuildRequest, BuildResult, Progress } from "./unitbuild.ts";

interface Tool {
  build(r: BuildRequest, p: Progress): Promise<BuildResult>;
}
// TRLC-LINKS: REQ-SND-730
function reply(r: BuildReply): void {
  postMessage(r);
}

closeNetwork();
globalThis.onmessage = async ({ data: { url, req } }: MessageEvent<BuildJob>) => {
  try {
    const tool = (await import(/* @vite-ignore */ url)) as Tool;
    const result = await tool.build(req, (stage, done) => reply({ t: "progress", stage, done }));
    const away = refusedAddress();
    if (away) throw new Error(away);
    reply({ t: "result", result });
  } catch (e) {
    reply({ t: "error", error: messageOf(e) });
  }
};
