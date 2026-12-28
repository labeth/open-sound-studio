// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
const KB = 1024;
const MB = KB * KB;
// TRLC-LINKS: REQ-SND-733
export function sizeText(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  return `${(bytes / MB).toFixed(bytes < 100 * MB ? 1 : 0)} MB`;
}
