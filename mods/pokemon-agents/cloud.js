// Shares the game with your other computers through a CouchDB document of yours. Off until you
// write ~/.config/herdr-app/pokemon-sync.curl, a curl config file with the document's address and
// a user. curl reads the password from there; it never goes on a command line, in the saved game or
// in a message.
import { appHome, exec, readTextFile, shared, writeTextFile } from "herdr";
import { exchange, freeOthers } from "./merge.js";
import { SAVE_KEY, hash } from "./progress.js";
import { DATA_REL } from "./sprites.js";
import { commit, game } from "./game.js";
import { addressIn, explain, readAnswer } from "./cloud-rules.js";

export const CONFIG = "pokemon-sync.curl";
export const FILE = "pokemon-game.json";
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

// Tells this computer from a copy of its files on another one. "" when it can't be known now: then
// nothing changes. Not by its name if there's anything better: networks rename computers.
let host = null;
export async function thisHost() {
  host ??= await (async () => {
    const id = await readTextFile("/etc/machine-id");
    if (id?.trim()) return id.trim();
    const mac = await exec("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"]).catch(() => null);
    const uuid = /"IOPlatformUUID" = "([^"]+)"/.exec(mac?.stdout ?? "")?.[1];
    return uuid ?? (await exec("uname", ["-n"])).stdout.trim();
  })().then((id) => id && hash(id).toString(36), () => "");
  return host;
}

const round = async (place) => exchange({ ...place, read: game, write: commit, now: Date.now(), host: await thisHost(), won: (events) => won.push(...events) });

// Joins this game with the copy in a folder, and leaves the result there: to carry it on a USB stick,
// in a synced folder or in a message. As often as you like.
export async function syncFolder(folder) {
  const path = `${folder.replace(/\/+$/, "")}/${FILE}`;
  if (busy) throw new Error("Busy syncing. Try again in a moment.");
  busy = true;
  try {
    const r = await round({
      get: async () => {
        const rev = await readTextFile(path);
        let doc = null;
        try { doc = rev === null ? null : JSON.parse(rev) ?? {}; } catch { throw new Error(`${FILE} in that folder isn't a saved Pokémon game.`); }
        return { rev, doc };
      },
      put: async (doc, rev) => { await writeTextFile(path, `${JSON.stringify(doc)}\n`, rev); return true; },
    });
    if (r.state === "waiting") throw new Error("Your game hasn't started yet. Try again in a few seconds.");
    return { path, computers: r.computers };
  } finally {
    busy = false;
  }
}

// One sync if it's due, or right now with `force`.
export async function syncCloud(force = false) {
  const changed = shared(SAVE_KEY) !== sentSave && Date.now() - cloud.at > SEND_AFTER && cloud.state === "on";
  if (busy || (!force && !changed && Date.now() < next)) return;
  busy = true;
  try {
    if (!(await address())) {
      const save = game();
      if (save?.server) { // it was on until now
        freeOthers(save);
        delete save.server;
        commit(save);
      }
      Object.assign(cloud, { state: "off", error: null });
      next = Date.now() + LOOK_EVERY;
      return;
    }
    if (cloud.state === "off") cloud.state = "starting";
    const r = await round({ get, put });
    if (r.state === "waiting") { next = Date.now() + 5000; return; }
    Object.assign(cloud, { state: "on", at: Date.now(), computers: r.computers, error: null });
    if (!shared(SAVE_KEY)?.server) commit({ ...game(), server: true });
    sentSave = shared(SAVE_KEY);
    next = Date.now() + PULL_EVERY;
  } catch (e) {
    Object.assign(cloud, { state: "error", error: String(e?.message ?? e) });
    next = Date.now() + PULL_EVERY;
  } finally {
    busy = false;
  }
}
