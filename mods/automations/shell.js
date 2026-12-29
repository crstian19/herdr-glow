// Scripts and the headless agent. `exec` has no environment option, so each script of a run is
// a small file in the run folder: it sets the HERDR_AUTO_* variables, goes to the folder of the
// automation and runs the command. Windows: pwsh. Elsewhere: bash, or sh without bash.

import { exec, hc, window } from "herdr";
import { writeFile } from "./store.js";
import { safePrompt } from "./agent.js";
import { HEADLESS, commandLine, headlessLine, posixScript, powershellScript, psq, shq, splitArgs } from "./quote.js";

export const isWin = () => window()?.platform === "windows";

export { splitArgs };

/** Writes the file of a script and returns the argv that runs it. */
async function scriptFile(dir, name, body, env, folder) {
  if (isWin()) {
    const path = `${dir}/${name}.ps1`;
    await writeFile(path, powershellScript(body, env, folder));
    return ["pwsh", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path]];
  }
  const path = `${dir}/${name}.sh`;
  await writeFile(path, posixScript(body, env, folder));
  // bash when it exists (inline scripts can use bash), else sh (for example Alpine).
  return ["sh", ["-c", 'if command -v bash >/dev/null 2>&1; then exec bash "$1"; else exec sh "$1"; fi', "sh", path]];
}

/**
 * Runs a check, pre or post script. Returns { code, out }. A script that cannot start, or that
 * runs longer than its timeout (seconds, max 600), gives code -1.
 */
export async function runScript({ dir, name, cmd, kind, env, folder, timeout }) {
  const [prog, args] = await scriptFile(dir, name, commandLine(cmd, kind, isWin()), env, folder);
  const ms = Math.min(600, Math.max(1, Number(timeout) || 60)) * 1000;
  try {
    const r = await exec(prog, args, { cwd: folder, timeout: ms });
    const out = [r.stdout, r.stderr].filter((s) => s && s.trim()).join("\n").trim();
    return { code: r.code, out };
  } catch (e) {
    const text = String(e?.message ?? e);
    return { code: -1, out: /time/i.test(text) ? `Timed out after ${ms / 1000} s.` : text };
  }
}

/** The built-in key for an agent: its program key, else the name of its program. */
export function headlessKey(agent) {
  if (!agent) return null;
  if (HEADLESS[agent.key]) return agent.key;
  const prog = String(agent.run?.[0] ?? "").replace(/\.(exe|cmd|ps1)$/i, "").split(/[\\/]/).pop();
  return HEADLESS[prog] ? prog : null;
}

export const builtinCommand = (key) => (HEADLESS[key] ? HEADLESS[key].map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ") : "");

/**
 * Starts the headless agent in a background terminal of herdr-core. Its stdout and stderr go
 * to output.txt. Returns the terminal address.
 */
export async function startHeadless({ dir, env, folder, key, command, args, prompt, labels }) {
  const promptFile = `${dir}/prompt.md`;
  await writeFile(promptFile, safePrompt(prompt));
  const line = headlessLine({ key, command, args, promptFile, dir }, isWin());
  if (!line) throw new Error("This agent has no built-in headless command. Write a custom command.");
  const out = `${dir}/output.txt`;
  const body = isWin()
    ? `$prompt = Get-Content -Raw -LiteralPath ${psq(promptFile)}\n& { ${line} } *> ${psq(out)}`
    : `prompt=$(cat ${shq(promptFile)})\n${line} > ${shq(out)} 2>&1`;
  const [prog, argv] = await scriptFile(dir, "agent", isWin() ? body : `${body}\nexit $?`, env, folder);
  const labelArgs = Object.entries(labels).flatMap(([k, v]) => ["--label", `${k}=${v}`]);
  const r = await hc(["run", "--bg", "--json", "--no-parent", ...labelArgs, "--cwd", folder, "--", prog, ...argv]);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || "hc run failed").trim());
  let address = null;
  try { address = JSON.parse(r.stdout)?.address ?? null; } catch { address = null; }
  if (!address) address = /\b((?:[\w-]+\/)?t[0-9a-z]+)\b/.exec(r.stdout)?.[1] ?? null;
  if (!address) throw new Error(`hc run gave no terminal: ${r.stdout.trim()}`);
  return address;
}

const NOT_FOUND = 3;

/**
 * The state of a core terminal: { state, exit_code, status, turn }, { state: "gone" } when
 * there is no such terminal, or null when hc could not say.
 */
export async function terminalInfo(address) {
  try {
    const r = await hc(["get", address, "--json"]);
    if (r.code === NOT_FOUND) return { state: "gone" };
    if (r.code !== 0) return null;
    const j = JSON.parse(r.stdout);
    return j?.terminal ?? j;
  } catch {
    return null;
  }
}

/** The last `lines` lines of a terminal's screen and history. */
export async function readTerminal(address, lines = 200) {
  const r = await hc(["read", address, "--lines", String(lines)]);
  return r.code === 0 ? r.stdout : "";
}

/** The last `lines` lines of a text. */
export const tail = (text, lines = 200) => String(text ?? "").split(/\r?\n/).slice(-lines).join("\n");
