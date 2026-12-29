import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { refusal } from "./place.mjs";

const SETTLE_MS = 1500;

export function herdrApp(home) {
  const call = (args) => execFileSync("herdr-app", args, {
    encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, HERDR_APP_HOME: home },
  });
  return {
    status() {
      try { return JSON.parse(call(["status"])); } catch { return null; }
    },
    run(command, args) {
      try { return call(["do", command, JSON.stringify(args)]); } catch (error) {
        throw refusal(`herdr-app ${command} failed: ${String(error.stdout || error.message).trim()}`);
      }
    },
    settle: () => new Promise((done) => { setTimeout(done, SETTLE_MS); }),
  };
}

export const onPath = (program, path = process.env.PATH ?? "") => path.split(delimiter).some((dir) => dir && existsSync(join(dir, program)));

const ERROR_FILES = ["layout.error", "keys.error"];

export function health(app, home) {
  const status = app.status();
  if (!status) return null;
  const files = ERROR_FILES.flatMap((name) => (existsSync(join(home, name)) ? [`${name}: ${readFileSync(join(home, name), "utf8").trim()}`] : []));
  return [...(status.errors ?? []).map((error) => JSON.stringify(error)), ...files];
}
