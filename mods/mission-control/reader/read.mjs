// Prints the mission of the agent in a herdr terminal as JSON, for the Mission control
// panel. It reads what the agent saved on this machine and sends nothing anywhere; its
// only file is a private cache of how far it had read.
import { execFileSync } from "node:child_process";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { readCrush, readOpencode } from "./databases.mjs";
import { anotherRuns, crushDatabase, identify, openFiles, readJson, registeredSession, transcript } from "./locate.mjs";
import { STATE_VERSION } from "./mission.mjs";
import { listOf, toldList } from "./list.mjs";
import { missionDir, missionFile, prune, writeState } from "./store.mjs";
import { args, emptyTrack, isRecord, record, string } from "./track.mjs";
import { foldLine, TRANSCRIPTS } from "./transcripts.mjs";

/** Raise it when a reader changes what it takes from a line, so that old caches are dropped. */
const CACHE_VERSION = 4;
const CHUNK = 4 * 1024 * 1024;
const NEWLINE = 10;

/** Whether the last read still ends at the end of a line: if not, the file was rewritten. */
function endsLine(fd, offset) {
  const byte = Buffer.alloc(1);
  return readSync(fd, byte, 0, 1, offset - 1) === 1 && byte[0] === NEWLINE;
}

/** Folds the complete lines after `cache.offset`. A shorter or replaced file starts again. */
export function advance(cache, reader, chunkSize = CHUNK) {
  const { size, ino } = statSync(cache.source);
  const fd = openSync(cache.source, "r");
  try {
    const rewritten = size < cache.offset || (cache.ino !== undefined && cache.ino !== ino) || (cache.offset > 0 && !endsLine(fd, cache.offset));
    const next = rewritten ? { ...cache, offset: 0, track: emptyTrack() } : cache;
    next.ino = ino;
    // A line longer than a chunk (an image) is kept in pieces until its end comes.
    let pieces = [];
    let at = next.offset;
    while (at < size) {
      const chunk = Buffer.allocUnsafe(Math.min(chunkSize, size - at));
      const count = readSync(fd, chunk, 0, chunk.length, at);
      if (count === 0) break;
      const bytes = chunk.subarray(0, count);
      let start = 0;
      for (let end = bytes.indexOf(NEWLINE); end >= 0; end = bytes.indexOf(NEWLINE, start)) {
        const last = bytes.subarray(start, end);
        foldLine(reader, next.track, (pieces.length ? Buffer.concat([...pieces, last]) : last).toString("utf8"));
        pieces = [];
        start = end + 1;
        next.offset = at + start;
      }
      if (start < count) pieces.push(bytes.subarray(start));
      at += count;
    }
    return next;
  } finally {
    closeSync(fd);
  }
}

function readTranscript(place, source, cacheFile) {
  const saved = readJson(cacheFile);
  const isSame = saved.version === CACHE_VERSION && saved.source === source && Number.isSafeInteger(saved.offset) && isRecord(saved.track?.mission);
  const cache = isSame ? saved : { version: CACHE_VERSION, source, offset: 0, track: emptyTrack() };
  const before = cache.offset;
  const next = advance(cache, TRANSCRIPTS[place.agent]);
  if (!isSame || next.offset !== before) {
    writeState(cacheFile, next);
    if (!isSame) prune(dirname(cacheFile));
  }
  if (place.agent === "kimi") next.track.title = string(readJson(join(dirname(source), "state.json")).custom_title) || next.track.title;
  return next.track;
}

/** "[[dd-]hh:]mm:ss" in seconds: the form of `ps -o etime=` on Linux and macOS alike. */
export function elapsed(text) {
  const match = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text.trim());
  if (!match) return undefined;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
}

/** When a process started, or 0 when it cannot be told. */
export function startOfProcess(pid) {
  if (!pid) return 0;
  try {
    const seconds = elapsed(execFileSync("ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8" }));
    // `ps` rounds to seconds; two more keep a session created right at the start.
    return seconds === undefined ? 0 : Date.now() - (seconds + 2) * 1000;
  } catch {
    return 0;
  }
}

function statusOf(info, place, asking) {
  if (!place.pid) return "ended";
  const { state } = record(info.status);
  if (state === "blocked" || asking) return "asking";
  return state === "working" ? "working" : "idle";
}

/** The state the panel shows, in the shape the pi extension writes plus what only a transcript says. */
export function present(info, place, track, since, updatedAt) {
  // A question or a sub-agent from before this process started died with the old one.
  const question = Object.values(track.questions).filter((item) => item.at >= since).at(-1);
  const helpers = track.helpers.filter((helper) => helper.finishedAt || (place.pid && helper.startedAt >= since));
  return {
    version: STATE_VERSION,
    agent: place.agent,
    cwd: place.cwd,
    title: track.title,
    status: statusOf(info, place, question),
    question: question?.text,
    questionAt: question?.at,
    recap: track.recap ?? (string(record(info.status).msg) || undefined),
    latest: track.latest,
    helpers: helpers.map(({ text, startedAt, finishedAt }) => ({ text, startedAt, finishedAt })),
    updatedAt,
    ...track.mission,
    ...(place.agent === "pi" ? { list: toldList(track.mission, track.title, updatedAt) } : {}),
  };
}

/** The pi extension knows more than its transcript says, so its state wins while that process runs. */
function extensionState(place, terminal, home, since) {
  if (place.agent !== "pi" || !place.pid) return undefined;
  const state = readJson(missionFile(terminal, missionDir(home)) ?? "");
  const isThis = state.version === STATE_VERSION && (!place.session || place.session.includes(string(state.session) || "\0"));
  return isThis && state.status !== "ended" && Number(state.updatedAt) >= since ? state : undefined;
}

const sharedFolder = (agent) => ({ problem: `Another ${agent} runs in this folder, so this session can't be told apart.` });

/** What the running process registered beats its command line, which may name an older session. */
export function currentPlace(place, home, since) {
  if (place.agent !== "claude" || (place.session && !place.fromArgs)) return place;
  const session = registeredSession(home, place.pid, since);
  return session ? { ...place, session, fromArgs: false } : place;
}

async function readDatabase(info, place, home, since) {
  const file = place.agent === "crush" ? crushDatabase(place.cwd) : undefined;
  let track;
  if (place.agent === "opencode") track = await readOpencode(home, place.session, place.cwd, since);
  else if (file) track = await readCrush(file, place.session, since);
  return track && present(info, place, track, since, track.updatedAt);
}

async function readSession(place, info, { terminal, cacheFile, home, since, others }) {
  // With no session id, any session of the folder would be a guess unless we know when the agent started.
  if (!place.session && !since) return undefined;
  const own = extensionState(place, terminal, home, since);
  if (place.agent === "opencode" || place.agent === "crush") {
    if (!place.session && others(place.agent, place.cwd, place.pid)) return sharedFolder(place.agent);
    return readDatabase(info, place, home, since);
  }
  const source = transcript(place, home, since, openFiles, others);
  const found = source && present(info, place, readTranscript(place, source, cacheFile), since, statSync(source).mtimeMs);
  if (!own) return found || (source === null ? sharedFolder(place.agent) : undefined);
  return { agent: "pi", latest: found?.latest, helpers: found?.helpers, ...own };
}

/** What the agent says about its session comes along with what its transcript tells. */
export async function read(terminal, info, home, { startOf = startOfProcess, others = anotherRuns } = {}) {
  const cacheFile = missionFile(terminal, join(missionDir(home), "agents"));
  const named = identify(info);
  if (!cacheFile || !named) return undefined;
  const since = startOf(named.pid);
  const place = currentPlace(named, home, since);
  const found = await readSession(place, info, { terminal, cacheFile, home, since, others });
  const list = listOf(home, place, terminal, since);
  if (!list) return found;
  const known = found && !found.problem ? found : { version: STATE_VERSION, agent: place.agent, status: statusOf(info, place), updatedAt: list.updatedAt };
  return { ...known, list };
}

export async function main(terminal = "") {
  if (!missionFile(terminal)) return;
  const info = args(execFileSync("hc", ["get", terminal], { encoding: "utf8", timeout: 5000 }));
  const state = await read(terminal, info, homedir());
  if (state) process.stdout.write(JSON.stringify(state));
}
