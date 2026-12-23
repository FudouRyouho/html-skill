// System browser discovery for the diagram renderer (Mermaid CLI drives a Chromium-family browser through puppeteer).
//
// Only FIXED absolute install locations are probed, per platform: there is no PATH lookup, nothing is executed to find a browser and nothing is downloaded.
// The first candidate that is a regular file wins; the order is the preference. WLG_MERMAID_BROWSER (an absolute path) overrides the whole search and is handled by mermaid.mjs.
import { stat } from "node:fs/promises";
import { win32 } from "node:path";

/** The locations probed on a platform, in order of preference. Pure: no filesystem access. */
export function browserCandidates(platform = process.platform, env = process.env) {
  if (platform === "win32") {
    const bases = [env.ProgramFiles || "C:\\Program Files", env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", env.LOCALAPPDATA].filter(Boolean);
    const relatives = [
      ["Microsoft", "Edge", "Application", "msedge.exe"],
      ["Google", "Chrome", "Application", "chrome.exe"],
      ["Chromium", "Application", "chrome.exe"],
    ];
    return relatives.flatMap((relative) => bases.map((base) => win32.join(base, ...relative)));
  }
  if (platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
  }
  return [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
    "/usr/bin/microsoft-edge-stable",
    "/snap/bin/chromium",
    "/opt/google/chrome/chrome",
  ];
}

const regularFile = async (path) => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

/**
 * @param {{ platform?: string, env?: Record<string, string | undefined>, isFile?: (path: string) => Promise<boolean> }} [options] `isFile` is injectable for tests.
 * @returns {Promise<{ browser: string | null, tried: string[] }>} the first candidate that is a regular file, and every location probed up to and including it
 */
export async function findSystemBrowser({ platform = process.platform, env = process.env, isFile = regularFile } = {}) {
  const tried = [];
  for (const candidate of browserCandidates(platform, env)) {
    tried.push(candidate);
    if (await isFile(candidate)) return { browser: candidate, tried };
  }
  return { browser: null, tried };
}
