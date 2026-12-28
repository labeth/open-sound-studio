// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The page compiles in a worker, which Node does not have: here the same compiler runs in place.
import { good, refusal } from "./helpers.ts";

export class CompileError extends Error {
  readonly diagnostics: unknown[];
  // TRLC-LINKS: REQ-SND-702
  constructor(diagnostics: unknown[]) {
    super("refused");
    this.diagnostics = diagnostics;
  }
}
export const setLibraries = () => {};
// TRLC-LINKS: REQ-SND-701
export async function compileFaust(source: string) {
  const r = await good(source).catch(async () => new CompileError(await refusal(source)));
  if (r instanceof CompileError) throw r;
  return r;
}
