// Every published example: a directory of examples/ holding a page manifest.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
export const examples = readdirSync(root)
  .filter((name) => existsSync(root + name + "/artifacts/json/page.json"))
  .map((name) => ({
    name,
    needsMermaid: readFileSync(root + name + "/document.html", "utf8").includes("data-wlg-diagram-hash"),
  }));
