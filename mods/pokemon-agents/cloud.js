// Shares the game with your other computers through a CouchDB document of yours. Off until you
// write ~/.config/herdr-app/pokemon-sync.curl, a curl config file with the document's address and
// a user. curl reads the password from there; it never goes on a command line, in the saved game or
// in a message.
import { appHome, exec, readTextFile, shared, writeTextFile } from "herdr";
import { exchange } from "./merge.js";
import { SAVE_KEY } from "./progress.js";
import { DATA_REL } from "./sprites.js";
import { commit, game } from "./game.js";
import { addressIn, explain, readAnswer } from "./cloud-rules.js";

export const CONFIG = "pokemon-sync.curl";
const LOOK_EVERY = 60e3; // for the config file, while there's none
const SEND_AFTER = 60e3; // when something changed here
const PULL_EVERY = 5 * 60e3; // to see what the others did

let won = []; // what syncing brought, for the strip to celebrate
export const takeWon = () => won.splice(0);

export const cloud = { state: "off", at: 0, computers: 0, error: null };
let busy = false, next = 0, sentSave = null;

const file = () => `${appHome()}/${CONFIG}`;

async function curl(more) {
  // -q first: only this config file. No redirects, so the password goes nowhere else.
  const r = await exec("curl", ["-q", "--config", file(), "--globoff", "--silent", "--show-error", "--max-time", "25", "--proto", "=https,http",
    "--write-out", "\n%{http_code}", ...more], { timeout: 30000 });
  if (r.code !== 0) throw new Error("Can't reach the server.");
  return readAnswer(r.stdout);
}

async function get() {
  const { status, body } = await curl([]);
  if (status === 200 && body?._rev) return { rev: body._rev, doc: body };
  if (status === 404 && (body?.reason === "missing" || body?.reason === "deleted")) return { rev: null, doc: null };
  throw new Error(explain(status, body));
}

async function put(doc, rev) {
  const path = `${appHome()}/${DATA_REL}/sync-body.json`;
  await writeTextFile(path, JSON.stringify(rev ? { ...doc, _rev: rev } : doc), await readTextFile(path));
  const { status, body } = await curl(["--request", "PUT", "--header", "Content-Type: application/json", "--data-binary", `@${path}`]);
  if (status === 409) return false;
  if (status === 201 || status === 202) return true;
  throw new Error(explain(status, body));
}

async function address() {
  const text = await readTextFile(file());
  if (text === null) return null;
  const open = await exec("find", ["-H", file(), "-perm", "-040", "-o", "-perm", "-004"]);
  if (open.code !== 0 || open.stdout.trim()) throw new Error(`Run chmod 600 on ${CONFIG}: other users of this computer can read the password in it.`);
  return addressIn(text);
}

// Without sharing, no Pokémon is out elsewhere.
function freeAll() {
  const save = game();
  if (!save?.away || !Object.keys(save.away).length) return;
  delete save.away;
  commit(save);
}

// One sync if it's due, or right now with `force`.
export async function syncCloud(force = false) {
  const changed = shared(SAVE_KEY) !== sentSave && Date.now() - cloud.at > SEND_AFTER && cloud.state === "on";
  if (busy || (!force && !changed && Date.now() < next)) return;
  busy = true;
  try {
    if (!(await address())) {
      freeAll();
      Object.assign(cloud, { state: "off", error: null });
      next = Date.now() + LOOK_EVERY;
      return;
    }
    if (cloud.state === "off") cloud.state = "starting";
    const r = await exchange({ read: game, write: commit, get, put, now: Date.now() });
    if (r.state === "waiting") { next = Date.now() + 5000; return; }
    Object.assign(cloud, { state: "on", at: Date.now(), computers: r.computers, error: null });
    sentSave = shared(SAVE_KEY);
    next = Date.now() + PULL_EVERY;
    won.push(...r.events);
  } catch (e) {
    Object.assign(cloud, { state: "error", error: String(e?.message ?? e) });
    next = Date.now() + PULL_EVERY;
  } finally {
    busy = false;
  }
}
