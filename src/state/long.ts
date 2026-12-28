// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { signal } from "@preact/signals";
import { watchLong } from "../lib/faust.ts";

/** Stops the compile that takes long; null when none does. */
export const stopLong = signal<{ stop: () => void } | null>(null);
watchLong((stop) => (stopLong.value = stop && { stop }));
