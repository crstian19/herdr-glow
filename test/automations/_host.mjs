import { registerHooks } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOST = new URL(import.meta.url).href;
registerHooks({
  resolve: (spec, context, next) => (spec === "herdr" ? { url: HOST, shortCircuit: true } : next(spec, context)),
});

export const host = {};

export function reset() {
  const home = mkdtempSync(join(tmpdir(), "au-host-"));
  mkdirSync(join(home, "data"));
  Object.assign(host, {
    home, shared: new Map(), terminals: [], panes: [], spaces: [], runs: [], hcCalls: [], notes: [],
    onRun: () => {}, onHc: () => ({ code: 0, stdout: "", stderr: "" }),
  });
}

export const appHome = () => host.home;
export const shared = (key) => host.shared.get(key);
export const setShared = (key, value) => host.shared.set(key, value);
export const agents = () => [];
export const terminals = () => host.terminals;
export const panes = () => host.panes;
export const spaces = () => host.spaces;
export const window = () => ({ visible: true, platform: "linux" });
export const notify = (note) => host.notes.push(note);
export const knownAgents = async () => [{ key: "claude", run: ["claude", "--skip"] }];
export const watchFolder = () => new Promise(() => {});
export const exec = async () => ({ code: 0, stdout: "", stderr: "" });
export const run = (name, args) => {
  host.runs.push([name, args]);
  host.onRun(name, args);
};
export const hc = async (args) => {
  host.hcCalls.push(args);
  return host.onHc(args);
};
export const readTextFile = async (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);
export const writeTextFile = async (path, text, expected) => {
  if ((await readTextFile(path)) !== expected) throw new Error("stale");
  writeFileSync(path, text);
};

export function fakeCx() {
  const cx = { pending: [], notify() {}, sleep: () => new Promise((done) => setImmediate(done)) };
  cx.spawn = (task) => cx.pending.push(task(cx));
  cx.settle = async () => {
    while (cx.pending.length) await cx.pending.shift();
  };
  return cx;
}
