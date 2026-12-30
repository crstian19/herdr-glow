#!/usr/bin/env node
// Run by an agent, in its herdr terminal, to say in words what its session is about:
//   mission.mjs < list.md   save the list the panel shows (`mission.mjs rules` explains it)
//   mission.mjs show        print the list of this session
//   mission.mjs hook        answer a Claude Code hook, whose event comes in stdin
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { listFile, listOf, readList } from "../reader/list.mjs";
import { identify, readJson, registeredSession } from "../reader/locate.mjs";
import { currentPlace, startOfProcess } from "../reader/read.mjs";
import { missionFile, prune, writeState } from "../reader/store.mjs";
import { args } from "../reader/track.mjs";
import { answer, rules } from "./hook.mjs";
import { mergeList, parseList, writeMarkdown } from "./list.mjs";

const quoted = (path) => (/^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`);
const COMMAND = `node ${quoted(fileURLToPath(import.meta.url))}`;

/** Where this session's list goes, or why it has none. */
function whereAmI(env, home) {
  const terminal = env.HC_TERMINAL_ID ?? "";
  if (!missionFile(terminal)) return { problem: "Not in a herdr terminal, so there is no panel: skip the list." };
  const named = identify(args(execFileSync("hc", ["get", terminal], { encoding: "utf8", timeout: 5000 })));
  if (!named?.pid) return { problem: "No known agent runs in this terminal: skip the list." };
  const since = startOfProcess(named.pid);
  const place = currentPlace(named, home, since);
  const mine = env.CLAUDE_CODE_SESSION_ID;
  if (place.agent === "claude" && mine && mine !== place.session) {
    // A `claude -p` started by the agent has the terminal of the one that started it.
    if (mine !== registeredSession(home, named.pid, since)) return { problem: "The panel follows another session of this terminal: skip the list." };
    place.session = mine;
  }
  return { place, terminal, since };
}

function save(env, home, markdown) {
  const { problem, place, terminal, since } = whereAmI(env, home);
  if (problem) return { text: problem };
  const written = parseList(markdown);
  if (written.errors.length) return { text: `Not saved:\n${written.errors.map((error) => `- ${error}`).join("\n")}`, code: 1 };
  const file = listFile(home, place, terminal);
  if (!file) return { text: "This session has no usable id: skip the list." };
  const { list, dropped } = mergeList(listOf(home, place, terminal, since), written, Date.now());
  writeState(file, list);
  prune(dirname(file));
  const gone = dropped.length ? ` Gone without being finished: ${dropped.join("; ")}. If one was finished, list it under Done.` : "";
  return { text: `Saved.${gone}` };
}

function show(env, home) {
  const { problem, place, terminal, since } = whereAmI(env, home);
  if (problem) return { text: problem };
  const list = listOf(home, place, terminal, since);
  return { text: list ? writeMarkdown(list) : "No list yet." };
}

/** Never fails and never says no: a broken panel must not stop the agent. */
function hook(env, home, input) {
  const event = args(input);
  const isHeadless = /^sdk/.test(env.CLAUDE_CODE_ENTRYPOINT ?? "");
  const file = listFile(home, { agent: "claude", session: String(event.session_id ?? "") }, "");
  if (!missionFile(env.HC_TERMINAL_ID) || isHeadless || !event.session_id || !file) return { text: "" };
  const memoryFile = file.replace(/\.json$/, ".hook.json");
  const { say, memory } = answer(event, { list: readList(file), memory: readJson(memoryFile), command: COMMAND });
  if (memory) writeState(memoryFile, memory);
  if (!say) return { text: "" };
  return { text: JSON.stringify({ hookSpecificOutput: { hookEventName: event.hook_event_name, additionalContext: say } }) };
}

function run([mode], env, home) {
  if (mode === "rules") return { text: rules(COMMAND) };
  if (mode === "show") return show(env, home);
  if (mode === "hook") {
    try {
      return hook(env, home, readFileSync(0, "utf8"));
    } catch {
      return { text: "" };
    }
  }
  return process.stdin.isTTY ? { text: rules(COMMAND) } : save(env, home, readFileSync(0, "utf8"));
}

const { text, code = 0 } = run(process.argv.slice(2), process.env, homedir());
if (text) console.log(text);
process.exitCode = code;
