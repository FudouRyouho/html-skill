// Shared helpers of the browser tests that drive a generated page: system browser lookup, a launcher bound to it, viewport-aware page load.
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launchBrowser } from "./browser-harness.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const browser = [process.env.CHROME_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));

export const launch = () => launchBrowser({ browserPath: browser });

/** Sets the viewport, navigates to a file URL and waits for the document to be complete (then a short settle). */
export async function load(b, url, { width, height = 800, mobile = width < 500 } = {}) {
  await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  const { errorText } = await b.send("Page.navigate", { url });
  if (errorText) throw new Error(`Navigation to ${url} failed: ${errorText}`);
  let state;
  for (let i = 0; i < 80; i++) {
    state = await b.evaluate("({ href: location.href, readyState: document.readyState })");
    if (state.href === url && state.readyState === "complete") { await sleep(400); return; }
    await sleep(100);
  }
  throw new Error(`Navigation to ${url} did not complete; last observed ${JSON.stringify(state)}`);
}
export const fileUrl = (file) => pathToFileURL(file).href;
