// ENGMODEL-OWNER-UNIT: FU-SND-PRACTICE
// Lets node read the JSON files that the studio imports, as Vite does: node --import ./listen-proof/json.mjs FILE
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// TRLC-LINKS: REQ-SND-912
function load(url, context, next) {
  if (!url.endsWith(".json")) return next(url, context);
  return { format: "module", source: `export default ${readFileSync(new URL(url), "utf8")}`, shortCircuit: true };
}
registerHooks({ load });
