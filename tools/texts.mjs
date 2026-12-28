// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// Lets Node import a .toml file as its text, as Vite does for an import that ends in ?raw. Modules with such an import
// have to be loaded after this one: with import().
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// TRLC-LINKS: REQ-SND-718, REQ-SND-970
function load(url, context, next) {
  if (!url.replace(/\?raw$/, "").endsWith(".toml")) return next(url, context);
  const source = `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))}`;
  return { format: "module", source, shortCircuit: true };
}
registerHooks({ load });
