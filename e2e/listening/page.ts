// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
// A page with nothing but the engine, for the tests of what only a listener is told.
import { engine } from "../../src/audio/engine.ts";

Object.assign(globalThis, { engine });
