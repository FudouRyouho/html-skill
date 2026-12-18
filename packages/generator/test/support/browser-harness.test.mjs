// Deterministic in-process lifecycle proof for packages/generator/test/support/browser-harness.mjs (no real browser).
// Run: node --test packages/generator/test/testing/browser-harness.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, writeFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchBrowser } from "./browser-harness.mjs";

const fast = { ready: 300, fetch: 200, websocket: 200, command: 200, exit: 150 };

// exitOnKill: true = exits on any kill; false = ignores SIGTERM, dies on SIGKILL; "never" = never exits.
function fakeSpawn({ writePort = true, exitOnKill = true, dieEarly = false } = {}) {
  const log = { kills: [], profile: null };
  const fn = (_path, args) => {
    const child = new EventEmitter();
    child.kill = (sig = "SIGTERM") => {
      log.kills.push(sig);
      if (exitOnKill === true || (exitOnKill === false && sig === "SIGKILL")) setTimeout(() => child.emit("exit"), 5);
      return true;
    };
    log.profile = args.find((a) => a.startsWith("--user-data-dir=")).slice(16);
    if (writePort) writeFileSync(join(log.profile, "DevToolsActivePort"), "9999\n/devtools/browser/x");
    if (dieEarly) setTimeout(() => child.emit("exit"), 20);
    return child;
  };
  return { fn, log };
}
class FakeWS extends EventEmitter {
  static mode = "ok";
  static reply = true;
  static instances = [];
  constructor() {
    super();
    FakeWS.instances.push(this);
    this.closed = false;
    if (FakeWS.mode === "ok") setTimeout(() => this.emit("open"), 1);
    if (FakeWS.mode === "error") setTimeout(() => this.emit("error"), 1);
  }
  addEventListener(t, f) { this.on(t, f); }
  send(s) {
    const { id } = JSON.parse(s);
    if (FakeWS.reply) setTimeout(() => this.emit("message", { data: JSON.stringify({ id, result: { result: { value: 42 } } }) }), 1);
  }
  close() { this.closed = true; this.emit("close"); }
}
const okFetch = async () => ({ json: async () => [{ type: "page", webSocketDebuggerUrl: "ws://x" }] });
const hangFetch = (_u, { signal }) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted"))));
const mkTmp = () => mkdtempSync(join(tmpdir(), "wlg-harness-test-"));
const base = (tmpRoot, over = {}) => ({ browserPath: "fake", tmpRoot, timeouts: fast, pollMs: 10, fetchFn: okFetch, WebSocketCtor: FakeWS, ...over });
async function rejects(p, phase, re) {
  await assert.rejects(p, (e) => { assert.equal(e.phase, phase); assert.match(e.message, re); return true; });
}
const noProfiles = (root) => { assert.deepEqual(readdirSync(root), []); rmSync(root, { recursive: true, force: true }); };

test("browser never ready: phase ready reported, own child killed, profile removed", async () => {
  const root = mkTmp(); const s = fakeSpawn({ writePort: false });
  await rejects(launchBrowser(base(root, { spawnFn: s.fn })), "ready", /DevToolsActivePort not written within 300ms.*child exited.*profile removed/);
  assert.deepEqual(s.log.kills, ["SIGTERM"]); noProfiles(root);
});

test("browser exits early: fails fast as ready, profile removed", async () => {
  const root = mkTmp(); const s = fakeSpawn({ writePort: false, dieEarly: true });
  const t0 = Date.now();
  await rejects(launchBrowser(base(root, { spawnFn: s.fn })), "ready", /exited before DevTools became ready/);
  assert.ok(Date.now() - t0 < 250); noProfiles(root);
});

test("spawn throws: phase spawn, profile removed", async () => {
  const root = mkTmp();
  await rejects(launchBrowser(base(root, { spawnFn: () => { throw new Error("ENOENT"); } })), "spawn", /ENOENT/);
  noProfiles(root);
});

test("hung /json fetch is bounded: phase discovery, cleanup done", async () => {
  const root = mkTmp(); const s = fakeSpawn();
  await rejects(launchBrowser(base(root, { spawnFn: s.fn, fetchFn: hangFetch })), "discovery", /timed out after 200ms.*profile removed/);
  assert.deepEqual(s.log.kills, ["SIGTERM"]); noProfiles(root);
});

test("no page target: phase discovery", async () => {
  const root = mkTmp(); const s = fakeSpawn();
  await rejects(launchBrowser(base(root, { spawnFn: s.fn, fetchFn: async () => ({ json: async () => [] }) })), "discovery", /no page target/);
  noProfiles(root);
});

test("WebSocket handshake that never opens is bounded: phase websocket; socket closed", async () => {
  const root = mkTmp(); const s = fakeSpawn(); FakeWS.mode = "hang"; FakeWS.instances = [];
  await rejects(launchBrowser(base(root, { spawnFn: s.fn })), "websocket", /handshake timed out after 200ms/);
  assert.ok(FakeWS.instances[0].closed); noProfiles(root);
});

test("WebSocket handshake error: phase websocket", async () => {
  const root = mkTmp(); const s = fakeSpawn(); FakeWS.mode = "error";
  await rejects(launchBrowser(base(root, { spawnFn: s.fn })), "websocket", /handshake failed/);
  noProfiles(root);
});

test("unanswered CDP command is bounded (phase command)", async () => {
  const root = mkTmp(); const s = fakeSpawn(); FakeWS.mode = "ok"; FakeWS.reply = false;
  const b = await launchBrowser(base(root, { spawnFn: s.fn }));
  await rejects(b.send("Page.navigate"), "command", /Page\.navigate timed out after 200ms/);
  await b.cleanup(); noProfiles(root);
});

test("cleanup rejects a pending CDP command promptly (not at its timeout)", async () => {
  const root = mkTmp(); const s = fakeSpawn(); FakeWS.mode = "ok"; FakeWS.reply = false;
  const b = await launchBrowser(base(root, { spawnFn: s.fn, timeouts: { ...fast, command: 5000 } }));
  const p = b.send("Runtime.evaluate");
  const settled = assert.rejects(p, /closed while a command was pending/);
  const t0 = Date.now();
  await b.cleanup();
  await settled;
  assert.ok(Date.now() - t0 < 1000); noProfiles(root);
});

test("success path: evaluate works; cleanup closes socket, kills only own child once, removes profile; idempotent", async () => {
  const root = mkTmp(); const s = fakeSpawn(); FakeWS.mode = "ok"; FakeWS.reply = true; FakeWS.instances = [];
  const b = await launchBrowser(base(root, { spawnFn: s.fn }));
  assert.equal(await b.evaluate("1+1"), 42);
  const r1 = await b.cleanup(); const r2 = await b.cleanup();
  assert.deepEqual(r1, { childExited: true, forced: false, profileRemoved: true }); assert.equal(r1, r2);
  assert.deepEqual(s.log.kills, ["SIGTERM"]); assert.ok(FakeWS.instances[0].closed);
  noProfiles(root);
});

test("child that ignores SIGTERM is force-killed within the bound; cleanup stays bounded", async () => {
  const root = mkTmp(); const s = fakeSpawn({ exitOnKill: false }); FakeWS.mode = "ok"; FakeWS.reply = true;
  const b = await launchBrowser(base(root, { spawnFn: s.fn }));
  const t0 = Date.now(); const r = await b.cleanup();
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(s.log.kills, ["SIGTERM", "SIGKILL"]);
  assert.equal(r.forced, true); assert.equal(r.childExited, true);
  noProfiles(root);
});

test("child that never exits: cleanup still returns, reports childExited=false, keeps profile; only own child signalled", async () => {
  const root = mkTmp(); const s = fakeSpawn({ exitOnKill: "never" }); FakeWS.mode = "ok"; FakeWS.reply = true;
  const b = await launchBrowser(base(root, { spawnFn: s.fn }));
  const t0 = Date.now(); const r = await b.cleanup();
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(r.childExited, false); assert.equal(r.profileRemoved, false);
  assert.deepEqual(s.log.kills, ["SIGTERM", "SIGKILL"]);
  assert.ok(existsSync(s.log.profile)); rmSync(root, { recursive: true, force: true });
});
