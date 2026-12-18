// Bounded DevTools browser harness for tests. Spawns ONE browser child, owns only that child, and cleans up
// (socket, child, profile) on every path, including when the browser never becomes ready.
// Every wait is bounded and failures name the phase: spawn | ready | discovery | websocket | command | cleanup.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const DEFAULT_TIMEOUTS = { ready: 15000, fetch: 5000, websocket: 5000, command: 10000, exit: 3000 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class HarnessError extends Error {
  constructor(phase, message) { super(`browser harness [${phase}] ${message}`); this.phase = phase; }
}

// Races a promise with a timer; the timer is always cleared.
function bounded(phase, ms, what, promise) {
  let timer;
  const t = new Promise((_, rej) => { timer = setTimeout(() => rej(new HarnessError(phase, `${what} timed out after ${ms}ms`)), ms); });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

export async function launchBrowser({
  browserPath, spawnFn = spawn, fetchFn = globalThis.fetch, WebSocketCtor = globalThis.WebSocket,
  tmpRoot = tmpdir(), timeouts = {}, pollMs = 50, extraArgs = [],
} = {}) {
  const to = { ...DEFAULT_TIMEOUTS, ...timeouts };
  const profile = mkdtempSync(join(tmpRoot, "wlg-code-browser-"));
  let child; let ws; let exited = false; let cleaned = null;
  const pending = new Map();
  const failPending = (err) => { for (const [, p] of pending) p.rej(err); pending.clear(); };
  const cleanup = () => (cleaned ||= (async () => {
    const report = { childExited: true, forced: false, profileRemoved: true };
    failPending(new HarnessError("cleanup", "browser closed while a command was pending"));
    try { ws?.close(); } catch { /* already closed */ }
    if (child && !exited) {
      const gone = () => new Promise((r) => { if (exited) r(); else child.once("exit", r); });
      try { child.kill(); } catch { /* ignore */ }
      await bounded("cleanup", to.exit, "browser exit", gone()).catch(async () => {
        report.forced = true;
        try { child.kill("SIGKILL"); } catch { /* ignore */ }
        await bounded("cleanup", to.exit, "browser forced exit", gone()).catch(() => { report.childExited = false; });
      });
    }
    // Only delete the profile when our child is gone (Windows keeps locks otherwise); bounded retries.
    if (report.childExited) {
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { report.profileRemoved = false; }
    } else report.profileRemoved = false;
    return report;
  })());
  try {
    try {
      child = spawnFn(browserPath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--no-default-browser-check", ...extraArgs, "about:blank"], { stdio: "ignore" });
    } catch (e) { throw new HarnessError("spawn", `cannot start browser: ${e.message}`); }
    let spawnErr = null;
    child.once?.("error", (e) => { spawnErr = e; exited = true; });
    child.once?.("exit", () => { exited = true; });
    // ready: wait for the DevToolsActivePort file, failing fast if our child dies.
    const file = join(profile, "DevToolsActivePort");
    const deadline = Date.now() + to.ready;
    let text = null;
    while (text === null) {
      if (existsSync(file)) { try { const t = readFileSync(file, "utf8"); if (t.split("\n")[0].trim()) text = t; } catch (e) { if (!/EBUSY|EPERM/.test(String(e.code))) throw e; /* the browser is still writing it: poll again */ } }
      if (text !== null) break;
      if (spawnErr) throw new HarnessError("ready", `browser failed to start: ${spawnErr.message}`);
      if (exited) throw new HarnessError("ready", "browser exited before DevTools became ready");
      if (Date.now() >= deadline) throw new HarnessError("ready", `DevToolsActivePort not written within ${to.ready}ms`);
      await sleep(pollMs);
    }
    const port = text.split("\n")[0].trim();
    const ac = new AbortController();
    const targets = await bounded("discovery", to.fetch, "target discovery", (async () => {
      const res = await fetchFn(`http://127.0.0.1:${port}/json`, { signal: ac.signal });
      return res.json();
    })().catch((e) => { throw e instanceof HarnessError ? e : new HarnessError("discovery", `target discovery failed: ${e.message}`); })).finally(() => ac.abort());
    const page = Array.isArray(targets) && targets.find((t) => t.type === "page");
    if (!page) throw new HarnessError("discovery", "no page target found");
    ws = new WebSocketCtor(page.webSocketDebuggerUrl);
    await bounded("websocket", to.websocket, "handshake", new Promise((res, rej) => {
      ws.addEventListener("open", res);
      ws.addEventListener("error", () => rej(new HarnessError("websocket", "handshake failed")));
      ws.addEventListener("close", () => rej(new HarnessError("websocket", "closed before open")));
    }));
    ws.addEventListener("close", () => failPending(new HarnessError("command", "socket closed with a command pending")));
    ws.addEventListener("message", (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      const p = m.id && pending.get(m.id);
      if (p) { pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    });
  } catch (e) {
    const report = await cleanup();
    e.message += ` (cleanup: child ${report.childExited ? "exited" : "STILL RUNNING"}${report.forced ? ", forced" : ""}, profile ${report.profileRemoved ? "removed" : "kept"})`;
    throw e;
  }
  let id = 0;
  const send = (method, params = {}) => {
    const k = ++id;
    const p = new Promise((res, rej) => { pending.set(k, { res, rej }); try { ws.send(JSON.stringify({ id: k, method, params })); } catch (e) { pending.delete(k); rej(new HarnessError("command", `${method} send failed: ${e.message}`)); } });
    return bounded("command", to.command, method, p).catch((e) => { pending.delete(k); throw e; });
  };
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
    return r.result.value;
  };
  return { send, evaluate, cleanup, profile };
}
