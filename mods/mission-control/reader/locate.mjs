// Which agent a herdr terminal runs and where that agent keeps the session. Nothing is
// installed in the agents: it is worked out from the terminal, its process and their files.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { args, record, records, string } from "./track.mjs";

export const AGENTS = ["claude", "codex", "pi", "omp", "agy", "gemini", "kimi", "opencode", "crush"];

const ALIASES = { "claude-code": "claude", antigravity: "agy", "gemini-cli": "gemini", "kimi-cli": "kimi" };
const agentOf = (name) => {
  const key = basename(string(name)).replace(/\.(?:js|mjs|cjs|exe)$/, "");
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : AGENTS.find((agent) => agent === key);
};

/** Per agent, since a flag means different things: `codex -s` is the sandbox, not a session. */
const RESUME_FLAGS = {
  claude: ["--resume", "-r"],
  codex: ["resume"],
  pi: ["--session"],
  omp: ["--session", "--resume", "-r", "--restore"],
  agy: ["--conversation"],
  gemini: ["--resume", "-r"],
  kimi: ["--session", "-S", "--resume", "-r"],
  opencode: ["--session", "-s"],
  crush: ["--session", "-s"],
};

/** An id that is safe to look for as part of a file name. */
const isId = (session) => /^[\w-]{6,}$/.test(session);

/** The session named on the command line. A search word or "latest" names none. */
function resumedBy(agent, argv) {
  const words = argv.flatMap((word) => (/^--[\w-]+=/.test(word) ? [word.slice(0, word.indexOf("=")), word.slice(word.indexOf("=") + 1)] : [word]));
  const flag = words.findIndex((word, i) => i > 0 && RESUME_FLAGS[agent].includes(word));
  const value = flag > 0 ? (words[flag + 1] ?? "") : "";
  return isAbsolute(value) || (isId(value) && /\d/.test(value)) ? value : undefined;
}

/**
 * @typedef {{ agent: string, session?: string, fromArgs?: boolean, cwd: string, pid?: number }} Place
 * `session` is an id or a file, when the terminal says which one; `fromArgs` when only the
 * command line did, which a later /clear leaves behind. No `pid`: the agent has ended.
 */

/** Reads what `hc get` says about a terminal. @returns {Place | undefined} */
export function identify(info) {
  const foreground = record(info.foreground);
  const argv = (Array.isArray(foreground.argv) ? foreground.argv : []).map(string);
  // The first words only: an agent's name can also be inside its prompt.
  const running = agentOf(foreground.name) ?? agentOf(argv[0]) ?? (/^(?:node|bun)/.test(basename(argv[0] ?? "")) ? agentOf(argv[1]) : undefined);
  const labels = record(info.labels);
  const labelled = agentOf(labels["focus-resume.agent"]);
  const agent = running ?? labelled;
  if (!agent) return undefined;
  /** @type {Place} */
  const place = { agent, cwd: string(foreground.cwd) || string(info.cwd) };
  if (running) place.pid = Number(foreground.pid) || undefined;
  // The label follows the agent when it changes session; its arguments do not. A label left
  // by another agent says nothing about this one.
  const label = labelled === agent ? string(labels["focus-resume.session"]) : "";
  const session = label || (running ? resumedBy(agent, argv) : undefined);
  if (session && !session.startsWith("-")) {
    place.session = session;
    if (!label) place.fromArgs = true;
  }
  return place;
}

const listDir = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const statOf = (file) => statSync(file, { throwIfNoEntry: false });
const inside = (root, file) => {
  const path = relative(root, resolve(file));
  return path !== "" && !path.startsWith("..") && !isAbsolute(path);
};

/** The files a process or its children hold open (Linux only). */
export function openFiles(pid, proc = "/proc", depth = 2) {
  const fds = listDir(`${proc}/${pid}/fd`).flatMap((fd) => {
    try {
      return [readlinkSync(`${proc}/${pid}/fd/${fd}`)];
    } catch {
      return [];
    }
  });
  if (!depth) return fds;
  let children = "";
  try {
    children = readFileSync(`${proc}/${pid}/task/${pid}/children`, "utf8");
  } catch {}
  return [...fds, ...children.split(" ").filter(Boolean).flatMap((child) => openFiles(child, proc, depth - 1))];
}

const listProcesses = () => {
  try {
    const text = execFileSync("ps", ["-A", "-o", "pid=,ppid=,args="], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
    return text.split("\n").flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
      return match ? [{ pid: Number(match[1]), ppid: Number(match[2]), args: match[3] }] : [];
    });
  } catch {
    return [];
  }
};

const folderOfProcess = (pid) => {
  try {
    if (existsSync("/proc/self/cwd")) return readlinkSync(`/proc/${pid}/cwd`);
    const text = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { encoding: "utf8" });
    return /^n(.*)$/m.exec(text)?.[1];
  } catch {
    return undefined;
  }
};

function agentOfCommand(command) {
  const [program = "", ...rest] = command.trim().split(/\s+/);
  if (rest[0] === "mcp") return undefined;
  return agentOf(program) ?? (/^(?:node|bun)/.test(basename(program)) ? agentOf(rest.find((word) => !word.startsWith("-"))) : undefined);
}

/** A process, what started it and what it started: one agent can be several of them. */
function familyOf(pid, processes) {
  const parents = new Map(processes.map((entry) => [entry.pid, entry.ppid]));
  const family = new Set();
  for (let up = pid; up > 1 && !family.has(up); up = parents.get(up)) family.add(up);
  const down = [pid];
  while (down.length) {
    const parent = down.pop();
    for (const entry of processes) {
      if (entry.ppid !== parent || entry.pid === parent) continue;
      family.add(entry.pid);
      down.push(entry.pid);
    }
  }
  return family;
}

/** Whether an agent of the same kind, other than the one with this pid, is running in the folder. */
export function anotherRuns(agent, cwd, pid, { list = listProcesses, folderOf = folderOfProcess } = {}) {
  let folder = cwd;
  try {
    folder = realpathSync(cwd);
  } catch {}
  const processes = list();
  const own = pid ? familyOf(pid, processes) : new Set();
  return processes.some((entry) => !own.has(entry.pid) && agentOfCommand(entry.args) === agent && folderOf(entry.pid) === folder);
}

/** The session Claude Code registers for its running process; it follows /clear and /resume. */
export function registeredSession(home, pid, since) {
  if (!pid) return undefined;
  const entry = readJson(join(home, ".claude/sessions", `${pid}.json`));
  const isThisRun = entry.pid === pid && Number(entry.startedAt) >= since;
  return isThisRun && isId(string(entry.sessionId)) ? entry.sessionId : undefined;
}

/**
 * The session of an agent that did not say which: the one its process holds open. Else, alone
 * in its folder, one written since it started: one created since then, else the one written
 * last. With another agent there, nothing tells their files apart: null.
 */
function pickSession(files, since, { agent, cwd, pid }, held, others) {
  const live = files.flatMap((file) => {
    const info = statOf(file);
    return info && info.mtimeMs >= since ? [{ file, at: info.mtimeMs, born: info.birthtimeMs }] : [];
  });
  if (!live.length) return others(agent, cwd, pid) ? null : undefined;
  live.sort((a, b) => b.at - a.at);
  const open = new Set(held(pid));
  const holds = live.find(({ file }) => open.has(file));
  if (holds) return holds.file;
  if (others(agent, cwd, pid)) return null;
  return (live.find(({ born }) => born >= since) ?? live[0]).file;
}

/** The start of a file, enough for Codex's folder and not its long instructions. */
function headOf(file) {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(4096);
    return buffer.toString("utf8", 0, readSync(fd, buffer));
  } finally {
    closeSync(fd);
  }
}

export const readJson = (file) => {
  try {
    return args(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
};

const jsonlIn = (dir) => listDir(dir).filter((name) => name.endsWith(".jsonl")).map((name) => join(dir, name));
const under = (root) => listDir(root).map((name) => join(root, name));

const ROOTS = {
  claude: ".claude/projects",
  codex: ".codex/sessions",
  pi: ".pi/agent/sessions",
  omp: ".omp/agent/sessions",
  agy: ".gemini/antigravity-cli",
  gemini: ".gemini/tmp",
  kimi: ".kimi/sessions",
};

/** pi names the folder after the whole path, omp after the path inside the home. */
function piFiles(base, cwd, session) {
  if (session) return under(base).flatMap(jsonlIn).filter((file) => basename(file).includes(session));
  const dashed = (path) => path.replace(/[/\\:]/g, "-");
  const fromHome = relative(resolve(base, "../../.."), cwd);
  return [`--${dashed(cwd.replace(/^\//, ""))}--`, `-${dashed(fromHome)}`].flatMap((name) => jsonlIn(join(base, name)));
}

function agyIds(history, cwd) {
  let text = "";
  try {
    text = readFileSync(history, "utf8");
  } catch {}
  const entries = records(text.split("\n").map((line) => args(line)));
  return [...new Set(entries.filter((entry) => entry.workspace === cwd).map((entry) => string(entry.conversationId)).filter(isId))];
}

const FILES = {
  claude: (base, cwd, session) =>
    session ? under(base).map((dir) => join(dir, `${session}.jsonl`)) : jsonlIn(join(base, cwd.replace(/[^a-zA-Z0-9]/g, "-"))),

  codex(base, cwd, session, since) {
    const files = under(base).flatMap(under).flatMap(under).flatMap(jsonlIn);
    if (session) return files.filter((file) => file.endsWith(`-${session}.jsonl`));
    return files.filter((file) => {
      if ((statOf(file)?.mtimeMs ?? 0) < since) return false;
      const head = headOf(file);
      // Its sub-agents write their own files in the same folder.
      return head.includes(`"cwd":${JSON.stringify(cwd)}`) && !/"thread_source":"subagent"|"source":\{"subagent"/.test(head);
    });
  },

  pi: piFiles,
  omp: piFiles,

  agy(base, cwd, session) {
    const ids = session ? [session] : agyIds(join(base, "history.jsonl"), cwd);
    return ids.map((id) => join(base, "brain", id, ".system_generated/logs/transcript_full.jsonl"));
  },

  gemini(base, cwd, session) {
    if (session) return under(base).flatMap((dir) => jsonlIn(join(dir, "chats"))).filter((file) => file.endsWith(`-${session.slice(0, 8)}.jsonl`));
    const slug = string(record(readJson(join(base, "../projects.json")).projects)[cwd]);
    return slug ? jsonlIn(join(base, basename(slug), "chats")) : [];
  },

  kimi(base, cwd, session) {
    const dirs = session ? under(base).map((dir) => join(dir, session)) : under(join(base, createHash("md5").update(cwd).digest("hex")));
    return dirs.map((dir) => join(dir, "wire.jsonl"));
  },
};

/** The transcript of a session, for the agents that keep one file per session. */
export function transcript(place, home, since, held = openFiles, others = anotherRuns) {
  const { agent, session, cwd } = place;
  if (!Object.hasOwn(ROOTS, agent)) return undefined;
  const base = join(home, ROOTS[agent]);
  if (session && isAbsolute(session)) return inside(base, session) && session.endsWith(".jsonl") && existsSync(session) ? session : undefined;
  if (session && !isId(session)) return undefined;
  const files = FILES[agent](base, cwd, session, since);
  return session ? files.find((file) => existsSync(file)) : pickSession(files, since, place, held, others);
}

/** The database of the project a Crush session runs in: the closest folder up that has one. */
export function crushDatabase(cwd) {
  if (!isAbsolute(cwd)) return undefined;
  for (let dir = cwd; ; dir = resolve(dir, "..")) {
    const file = join(dir, ".crush/crush.db");
    if (existsSync(file)) return file;
    if (dir === resolve(dir, "..")) return undefined;
  }
}
