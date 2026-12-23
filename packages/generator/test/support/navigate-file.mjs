import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function navigateFile(b, file) {
  const url = pathToFileURL(file).href;
  const { errorText } = await b.send("Page.navigate", { url });
  assert.ok(!errorText, `Navigation to ${url} failed: ${errorText}`);
  let state;
  for (let i = 0; i < 80; i++) {
    state = await b.evaluate("({ href: location.href, readyState: document.readyState })");
    // The previous document can still be complete while the requested one is loading.
    if (state.href === url && state.readyState === "complete") return;
    await sleep(100);
  }
  assert.fail(`Navigation to ${url} did not complete; last observed ${JSON.stringify(state)}`);
}
