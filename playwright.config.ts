// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
import { defineConfig } from "@playwright/test";
import { browser, playsByItself } from "./e2e/browsers.ts";
import "./tools/texts.mjs";

const port = 4174;
/** The built page (npm run build) from a plain file server, in Chromium, or in the browser that tools/otherbrowser.mjs names. */
export default defineConfig({
  // Some tests build a sound in the page, which takes its time on a busy computer, and twice that outside Chromium.
  timeout: browser === "chromium" ? 180_000 : 360_000,
  testDir: "e2e",
  // Firefox and WebKit are slower here: what Chromium does in half a second took Firefox two and more.
  expect: { timeout: browser === "chromium" ? 5000 : 30_000 },
  fullyParallel: true,
  workers: 3,
  reporter: "line",
  use: {
    actionTimeout: 30_000,
    baseURL: `http://127.0.0.1:${port}/`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
    browserName: browser,
    launchOptions: playsByItself,
  },
  webServer: {
    command: `python3 -m http.server --bind 127.0.0.1 --directory dist ${port}`,
    port,
    reuseExistingServer: false,
  },
});
