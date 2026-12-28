// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// The native app around the page, if there is one: its commands, and the messages they send back.
// TRLC-LINKS: REQ-SND-700
export function isNative(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}
/** Runs a command of the native app. `on` receives what the command reports while it runs. */
// TRLC-LINKS: REQ-SND-700
export async function command<R, M = never>(
  name: string,
  args: Record<string, unknown> = {},
  on?: (m: M) => void,
): Promise<R> {
  const { Channel, invoke } = await import("@tauri-apps/api/core");
  if (!on) return invoke<R>(name, args);
  const ch = new Channel<M>();
  ch.onmessage = on;
  return invoke<R>(name, { ...args, on: ch });
}
