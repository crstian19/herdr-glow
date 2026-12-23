// Fetches and prepares the art. Nothing Pokémon ships with this mod: on first use it
// downloads sprite sheets from PMDCollab's SpriteCollab and menu icons from PokeAPI into
// ~/.config/herdr-app/data/pokemon-agents/, and cuts them into GIFs with ImageMagick.
import { exec, appHome, settings } from "herdr";
import * as fs from "fs/promises";
import { AVAILABLE } from "./names.js";
import { spriteScale, heightOf } from "./pick.js";

export const DATA_REL = "data/pokemon-agents";
const DATA = `${appHome()}/${DATA_REL}`;
const PMD = "https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/sprite";
const ICONS = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-vii/icons";
// Bump when the GIF recipe changes, so old caches are rebuilt.
const VERSION = 6;

// PMD sheets have one row per facing: 0 down, 1 down-right, 2 right, 3 up-right,
// 4 up, 5 up-left, 6 left, 7 down-left. Walk sideways, stand facing the viewer.
const CUTS = [
  ["walkR", "Walk", 2],
  ["walkL", "Walk", 6],
  ["idleR", "Idle", 1],
  ["idleL", "Idle", 7],
  ["sleep", "Sleep", 0],
];

const pad = (id) => String(id).padStart(4, "0");

// ImageMagick 7 is `magick`; 6 is `convert` + `identify`. Null when neither runs.
let tools = null;
export async function imageMagick() {
  if (tools) return tools;
  const ok = async (cmd, args) => (await exec(cmd, args).catch(() => null))?.code === 0;
  if (await ok("magick", ["-version"])) tools = { convert: ["magick"], identify: ["magick", "identify"], mogrify: ["magick", "mogrify"] };
  else if (await ok("convert", ["-version"])) tools = { convert: ["convert"], identify: ["identify"], mogrify: ["mogrify"] };
  else tools = false;
  return tools;
}

async function im(kind, args) {
  const t = await imageMagick();
  if (!t) throw new Error("ImageMagick not found");
  const [cmd, ...pre] = t[kind];
  const r = await exec(cmd, [...pre, ...args]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `${cmd} failed`);
  return r.stdout.trim();
}

async function curl(pairs) {
  const args = ["-sfL", "--retry", "2", "--connect-timeout", "10"];
  for (const [file, url] of pairs) args.push("-o", file, url);
  const r = await exec("curl", args);
  if (r.code !== 0) throw new Error(`download failed (curl ${r.code})`);
}

function parseAnims(xml) {
  const anims = {};
  for (const m of xml.matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)) {
    const body = m[1];
    const get = (tag) => body.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1];
    const name = get("Name");
    if (!name) continue;
    anims[name] = {
      name,
      copyOf: get("CopyOf") ?? null,
      fw: Number(get("FrameWidth")),
      fh: Number(get("FrameHeight")),
      durations: [...body.matchAll(/<Duration>(\d+)<\/Duration>/g)].map((d) => Number(d[1])),
    };
  }
  return anims;
}

// Follows CopyOf ("Idle is the same as Walk") to the animation that owns a sheet.
function resolve(anims, name) {
  let a = anims[name];
  for (let hops = 0; a?.copyOf && hops < 4; hops++) a = anims[a.copyOf];
  return a && a.fw > 0 && a.fh > 0 ? a : null;
}

// The height the Pokémon fills in the first frame of walking right (row 2), in sheet pixels.
async function walkHeight(sheet, walk) {
  const h = await im("convert", [sheet, "-crop", `${walk.fw}x${walk.fh}+0+${2 * walk.fh}`, "+repage", "-trim", "-format", "%h", "info:"]);
  return Number(h) || walk.fh;
}

// Herdr's zoom (settings.json): sprites are made at the screen's pixels, so they're shown 1:1
// and stay sharp. Drawn at 2x and zoomed 120%, a GIF was resampled by the GPU and came out soft.
export const screenZoom = () => (Number(settings()?.zoom) > 0 ? Number(settings().zoom) : 1);

// One facing of one animation as a looping GIF, blown up with nearest neighbour to `scale` times
// the zoom. Returns its size and the box its visible pixels fill (feet = box bottom), in the
// strip's unzoomed units.
async function cut(sheet, anim, row, scale, out, zoom = 1) {
  const [w, h] = (await im("identify", ["-format", "%w %h", sheet])).split(" ").map(Number);
  const rows = Math.max(1, Math.floor(h / anim.fh));
  const cols = Math.max(1, Math.floor(w / anim.fw));
  const y = Math.min(row, rows - 1) * anim.fh;
  const n = Math.min(cols, anim.durations.length || cols);
  // Durations are game frames (1/60 s); GIF delays are 1/100 s.
  const cs = (anim.durations.length ? anim.durations : [10]).slice(0, n).map((d) => Math.max(2, Math.round((d * 100) / 60)));
  const delay = cs.slice(0, -1).map((c, i) => `t==${i}?${c}:`).join("") + cs[cs.length - 1];
  const pw = Math.round(anim.fw * scale * zoom);
  const ph = Math.round(anim.fh * scale * zoom);
  await im("convert", [
    sheet, "-crop", `${n * anim.fw}x${anim.fh}+0+${y}`, "+repage",
    "-crop", `${anim.fw}x${anim.fh}`, "+repage",
    "-filter", "point", "-resize", `${pw}x${ph}!`,
    "-set", "delay", `%[fx:${delay}]`, "-set", "dispose", "Background", "-loop", "0", out,
  ]);
  const box = await im("convert", [out, "-coalesce", "-background", "none", "-flatten", "-format", "%@", "info:"]);
  const m = box.match(/(\d+)x(\d+)\+(-?\d+)\+(-?\d+)/);
  const bb = m ? { x: +m[3], y: +m[4], w: +m[1], h: +m[2] } : { x: 0, y: 0, w: pw, h: ph };
  const u = (v) => v / zoom;
  return { w: u(pw), h: u(ph), box: { x: u(bb.x), y: u(bb.y), w: u(bb.w), h: u(bb.h) } };
}

// Builds (once) and returns the sprite set for a Pokémon: { walkR, walkL, idleR, idleL, sleep },
// each { path, w, h, box }. Cached on disk; meta.json is written last and marks it done.
// A shiny one comes from the species' shiny sheets; without them it wears the usual colors.
export async function loadSprite(id, shiny = false) {
  if (!shiny) return buildSprite(id, pad(id), `${PMD}/${pad(id)}`);
  return buildSprite(id, `${pad(id)}-shiny`, `${PMD}/${pad(id)}/0000/0001`).catch(() => loadSprite(id));
}

async function buildSprite(id, name, base) {
  const dir = `${DATA}/sprites/${name}`;
  const metaFile = `${dir}/meta.json`;
  if (await fs.exists(metaFile).catch(() => false)) {
    try {
      const meta = JSON.parse(await fs.readFile(metaFile, "utf8"));
      if (meta.version === VERSION && meta.zoom === screenZoom()) return meta;
    } catch {}
  }
  await fs.mkdir(dir, { recursive: true });
  await curl([[`${dir}/AnimData.xml`, `${base}/AnimData.xml`]]);
  const anims = parseAnims(await fs.readFile(`${dir}/AnimData.xml`, "utf8"));
  const walk = resolve(anims, "Walk");
  if (!walk) throw new Error("no walking animation");
  const pick = { Walk: walk, Idle: resolve(anims, "Idle") ?? walk };
  pick.Sleep = resolve(anims, "Sleep") ?? pick.Idle;
  const sheets = [...new Set(Object.values(pick).map((a) => a.name))];
  await curl(sheets.map((n) => [`${dir}/${n}.png`, `${base}/${n}-Anim.png`]));
  const scale = spriteScale(await walkHeight(`${dir}/${walk.name}.png`, walk), heightOf(id));
  const zoom = screenZoom();
  await exec("find", [dir, "-maxdepth", "1", "-name", "*.gif", "-delete"]);
  const meta = { version: VERSION, id, scale, zoom };
  for (const [key, which, row] of CUTS) {
    const anim = pick[which];
    const file = `${key}-z${Math.round(zoom * 100)}.gif`;
    const size = await cut(`${dir}/${anim.name}.png`, anim, row, scale, `${dir}/${file}`, zoom);
    meta[key] = { path: `${DATA_REL}/sprites/${name}/${file}`, ...size };
  }
  await fs.writeFile(metaFile, JSON.stringify(meta));
  return meta;
}

// A Pokémon's cry as an MP3 (Herdr plays MP3s), downloaded once into the data folder. Two sets:
//   "letsgo"   (default) the modern cries Let's Go uses, from PokeAPI's cries repo (OGG, made MP3 with ffmpeg)
//   "showdown" the MP3s Pokémon Showdown serves (named like "mrmime"), what the mod played before
// In both, Pikachu and Eevee use their voiced Let's Go partner cries (from Showdown).
// Each set caches under its own name, so switching never plays the other set's file.
export const CRY_SETS = [
  { id: "letsgo", label: "Let's Go" },
  { id: "showdown", label: "Showdown" },
];
export const DEFAULT_CRIES = "letsgo";
export const crySetOf = (v) => (CRY_SETS.some((s) => s.id === v) ? v : DEFAULT_CRIES);
const CRIES = "https://play.pokemonshowdown.com/audio/cries";
const LATEST = "https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest";
const CRY_OVERRIDES = { 25: "pikachu-starter", 133: "eevee-starter" };
const cryFile = (id, set) => (CRY_OVERRIDES[id] ? `${id}-${CRY_OVERRIDES[id]}` : set === "letsgo" ? `letsgo-${id}` : String(id));
const rawPath = (id, set) => `${DATA_REL}/cries/${cryFile(id, set)}.mp3`;
const cryName = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace("♀", "f").replace("♂", "m").replace(/[^a-z0-9]/g, "");

// The cry as downloaded (kept, so the softened ones can be rebuilt).
async function ensureRawCry(id, name, set) {
  const dir = `${DATA}/cries`;
  const file = cryFile(id, set);
  const out = `${dir}/${file}.mp3`;
  if (await fs.exists(out).catch(() => false)) return rawPath(id, set);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${dir}/${file}.part`;
  if (set === "letsgo" && !CRY_OVERRIDES[id]) {
    const ogg = `${dir}/${file}.part.ogg`;
    await curl([[ogg, `${LATEST}/${id}.ogg`]]);
    const r = await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", ogg, "-ar", "44100", "-codec:a", "libmp3lame", "-q:a", "4", "-f", "mp3", tmp]).catch(() => null);
    await exec("rm", ["-f", ogg]);
    if (!r || r.code !== 0) throw new Error("ffmpeg couldn't convert the Let's Go cry");
  } else {
    await curl([[tmp, `${CRIES}/${CRY_OVERRIDES[id] ?? cryName(name)}.mp3`]]);
  }
  // Herdr's fs has no rename: a finished download moves into place, so a cut-off one is never played.
  const mv = await exec("mv", ["-f", tmp, out]);
  if (mv.code !== 0) throw new Error(mv.stderr.trim() || "could not save the cry");
  return rawPath(id, set);
}

// Runs an ffmpeg filter from one cached cry to another; false when ffmpeg can't.
async function filtered(from, to, filter) {
  const tmp = `${to}.part.mp3`;
  const r = await exec("ffmpeg", ["-y", "-loglevel", "error", "-i", from, "-af", filter, "-codec:a", "libmp3lame", "-q:a", "4", tmp]).catch(() => null);
  if (!r || r.code !== 0) return false;
  return (await exec("mv", ["-f", tmp, to])).code === 0;
}

// The cry that plays: softened, since the games' cries are mastered loud and some (Gyarados, Gengar...)
// are startling. A touch higher (about a semitone), rumble and harsh highs cut, peaks squeezed, all made
// the same quiet loudness (-21 LUFS, about a quarter as loud), eased in and out. The raw cry when
// ffmpeg can't run. Bump SOFT when the recipe changes, so old softened files are rebuilt.
const SOFT = 1;
const SOFT_FILTER = "aresample=44100,asetrate=46746,aresample=44100,highpass=f=150,lowpass=f=3200," +
  "acompressor=threshold=0.125:ratio=4:attack=5:release=150,loudnorm=I=-21:TP=-6:LRA=6,aresample=44100," +
  "afade=t=in:d=0.05,areverse,afade=t=in:d=0.3,areverse";
const softFile = (id, set) => `${cryFile(id, set)}-soft${SOFT}`;
export const cryPath = (id, set = DEFAULT_CRIES) => `${DATA_REL}/cries/${softFile(id, crySetOf(set))}.mp3`;

export async function ensureCry(id, name, set = DEFAULT_CRIES) {
  set = crySetOf(set);
  const out = `${DATA}/cries/${softFile(id, set)}.mp3`;
  if (await fs.exists(out).catch(() => false)) return cryPath(id, set);
  const raw = await ensureRawCry(id, name, set);
  return (await filtered(`${appHome()}/${raw}`, out, SOFT_FILTER)) ? cryPath(id, set) : raw;
}

// The done chirp: the soft cry about 30% higher (so quicker too), quieter still, fading out.
// Null when ffmpeg can't run (the caller falls back to the cry).
export const chirpPath = (id, set = DEFAULT_CRIES) => `${DATA_REL}/cries/${softFile(id, crySetOf(set))}-done.mp3`;

export async function ensureChirp(id, name, set = DEFAULT_CRIES) {
  set = crySetOf(set);
  const out = `${DATA}/cries/${softFile(id, set)}-done.mp3`;
  if (await fs.exists(out).catch(() => false)) return chirpPath(id, set);
  const cry = await ensureCry(id, name, set);
  if (cry !== cryPath(id, set)) return null;
  const ok = await filtered(`${appHome()}/${cry}`, out, "aresample=44100,asetrate=57330,aresample=44100,volume=0.7,afade=t=out:st=0.45:d=0.35");
  return ok ? chirpPath(id, set) : null;
}

// PMDCollab portraits (40x40 faces) for the sidebar: one per expression the agent's status uses.
// Not every Pokémon has every expression; returns the ones it has. Cached, with have.json last.
const PORTRAITS = "https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master/portrait";
export const EMOTIONS = ["Normal", "Determined", "Worried", "Happy"];
export const portraitPath = (id, emotion) => `${DATA_REL}/portraits/${pad(id)}/${emotion}.png`;

export async function ensurePortraits(id) {
  const dir = `${DATA}/portraits/${pad(id)}`;
  const haveFile = `${dir}/have.json`;
  if (await fs.exists(haveFile).catch(() => false)) {
    try { return JSON.parse(await fs.readFile(haveFile, "utf8")); } catch {}
  }
  await fs.mkdir(dir, { recursive: true });
  const have = [];
  for (const e of EMOTIONS) {
    const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-o", `${dir}/${e}.png`, `${PORTRAITS}/${pad(id)}/${e}.png`]);
    if (r.code === 0) have.push(e);
    else if (r.code !== 22) throw new Error(`portrait download failed (curl ${r.code})`); // 22: this face doesn't exist
  }
  // An empty list is kept too: a Pokémon with no portraits at all isn't asked for again.
  await fs.writeFile(haveFile, JSON.stringify(have));
  return have;
}

// The picker's menu icons (40x30, doubled when ImageMagick is there). PokeAPI has one file each
// up to #809; later ones are cut from Showdown's icon sheet (40x30 cells, 12 a row, by Dex
// number), which needs ImageMagick: without it they have no icon. The marker names the set, so
// an older, smaller download is topped up.
export const iconPath = (id) => `${DATA_REL}/icons/${id}.png`;
const LAST_POKEAPI_ICON = 809;
const ICON_SHEET = "https://play.pokemonshowdown.com/sprites/pokemonicons-sheet.png";
const ICONS_VERSION = 2;

async function fromSheet(part, ids) {
  const sheet = `${part}/sheet.png`;
  await curl([[sheet, ICON_SHEET]]);
  for (const id of ids) {
    await im("convert", [sheet, "-crop", `40x30+${(id % 12) * 40}+${Math.floor(id / 12) * 30}`, "+repage", `${part}/${id}.png`]);
  }
  await exec("rm", ["-f", sheet]);
}

// Icons are made in a scratch folder and moved in finished, so a cut-off run never leaves a
// half-made or twice-doubled icon; one run at a time (the strip and the picker both ask). Icons
// that failed (a network hiccup, or no ImageMagick for the later ones) are tried again next time;
// the marker is written once every one is there.
async function makeIcons(ids) {
  const dir = `${DATA}/icons`;
  const marker = `${dir}/ready-v${ICONS_VERSION}`;
  if (await fs.exists(marker).catch(() => false)) return;
  const part = `${dir}/part`;
  await exec("rm", ["-rf", part]);
  await fs.mkdir(part, { recursive: true });
  const has = async (file) => fs.exists(file).catch(() => false);
  const missing = [];
  for (const id of ids) if (!(await has(`${dir}/${id}.png`))) missing.push(id);
  const pairs = missing.filter((id) => id <= LAST_POKEAPI_ICON).map((id) => [`${part}/${id}.png`, `${ICONS}/${id}.png`]);
  if (pairs.length) {
    const args = ["-sfL", "--retry", "2", "--connect-timeout", "10", "--parallel", "--parallel-max", "16"];
    for (const [file, url] of pairs) args.push("-o", file, url);
    await exec("curl", args);
  }
  const magick = await imageMagick();
  const later = missing.filter((id) => id > LAST_POKEAPI_ICON);
  if (magick && later.length) await fromSheet(part, later).catch(() => null);
  const made = [];
  for (const id of missing) if (await has(`${part}/${id}.png`)) made.push(`${part}/${id}.png`);
  if (made.length) {
    const doubled = magick && (await im("mogrify", ["-path", dir, "-scale", "200%", ...made]).then(() => true, () => false));
    if (!doubled) {
      const mv = await exec("mv", ["-f", ...made, `${dir}/`]);
      if (mv.code !== 0) throw new Error(mv.stderr.trim() || "could not save the icons");
    }
  }
  await exec("rm", ["-rf", part]);
  if (made.length === missing.length) await fs.writeFile(marker, String(Date.now()));
  else if (!made.length && pairs.length) throw new Error("icon download failed");
}

let iconsRun = null;
export function ensureIcons(ids = AVAILABLE) {
  iconsRun ??= makeIcons(ids).finally(() => { iconsRun = null; });
  return iconsRun;
}

// Pictures for the PC: a Pokémon's game sprite, the medals and the egg, from PokeAPI. Pixel art is
// blown up in whole steps at the screen's pixels; the medals are fitted to one size.
const POKEAPI = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
export const FRONT = 192; // px a game sprite is drawn at (96 doubled)
const MEDAL_PX = 96;

async function madeOnce(rel, url, args) {
  const out = `${appHome()}/${rel}`;
  if (await fs.exists(out).catch(() => false)) return rel;
  await fs.mkdir(out.slice(0, out.lastIndexOf("/")), { recursive: true });
  const tmp = `${out}.part.png`;
  await curl([[tmp, url]]);
  if (await imageMagick()) await im("mogrify", [...args, tmp]);
  const mv = await exec("mv", ["-f", tmp, out]);
  if (mv.code !== 0) throw new Error(mv.stderr.trim() || "could not save the picture");
  return rel;
}

export function ensureFront(id, shiny = false) {
  const px = Math.round(FRONT * screenZoom());
  return madeOnce(`${DATA_REL}/front/${id}${shiny ? "s" : ""}-${px}.png`, `${POKEAPI}/pokemon/${shiny ? "shiny/" : ""}${id}.png`,
    ["-filter", "point", "-resize", `${px}x${px}`]);
}

export const ensureEgg = () => madeOnce(`${DATA_REL}/egg.png`, `${POKEAPI}/pokemon/egg.png`, ["-trim", "+repage", "-scale", "200%", "-background", "none", "-gravity", "center", "-extent", "64x64"]);

// `art` as in dex.js: "badges/12" or "items/firium-z--bag".
export function ensureMedal(art) {
  const pixels = art.startsWith("items/") ? ["-filter", "point"] : [];
  return madeOnce(`${DATA_REL}/medals/${art.replace("/", "-")}.png`, `${POKEAPI}/${art}.png`,
    ["-trim", "+repage", ...pixels, "-resize", `${MEDAL_PX}x${MEDAL_PX}`, "-background", "none", "-gravity", "center", "-extent", `${MEDAL_PX}x${MEDAL_PX}`]);
}

// The Poké Ball an agent's Pokémon comes out of: PokeAPI's item icon, pixel-doubled, cut with
// ImageMagick into a still, wobble frames (tilted at 2x so the pixels stay square) and an open ball
// (lid up, light inside). The wobble is stills the strip steps through itself, so its shake sound
// lands on each rock: l1/l2 tilted one way, r1/r2 the other. All 60x60; the ball's bottom sits at y=48, centered at x=30. Cached, meta.json last.
const ballIcon = (kind) => `${POKEAPI}/items/${kind}-ball.png`;
const BALL_VERSION = 2;
export const BALL = { w: 60, h: 60, feet: 48, cx: 30, ball: 36 };

// `kind`: one of balls.js; each in its own folder, the plain one straight in ball/.
export async function ensureBall(kind = "poke") {
  const folder = kind === "poke" ? "ball" : `ball/${kind}`;
  const dir = `${DATA}/${folder}`;
  const metaFile = `${dir}/meta.json`;
  const rel = (f) => `${DATA_REL}/${folder}/${f}`;
  if (await fs.exists(metaFile).catch(() => false)) {
    try {
      const meta = JSON.parse(await fs.readFile(metaFile, "utf8"));
      if (meta.version === BALL_VERSION) return meta;
    } catch {}
  }
  if (!(await imageMagick())) throw new Error("ImageMagick not found");
  await fs.mkdir(dir, { recursive: true });
  const src = `${dir}/icon.png`;
  await curl([[src, ballIcon(kind)]]);
  const big = `${dir}/big.png`;
  await im("convert", [src, "-scale", "200%", big]);
  const turn = ["-background", "none", "-virtual-pixel", "transparent", "-filter", "point", "-interpolate", "nearest", "-distort", "SRT"];
  for (const a of [-18, -9, 9, 18]) await im("convert", [big, ...turn, `30,47 1 ${a}`, "+repage", `${dir}/tilt${a}.png`]);
  // Open: the lid (rows above the band) tipped back on its hinge, a glow where it was.
  await im("convert", [big, "-crop", "60x34+0+0", "+repage", "-background", "none", "-extent", "60x60",
    ...turn, "10,33 1 -22 10,29", "+repage", `${dir}/lid.png`]);
  await im("convert", [big, "-crop", "60x26+0+34", "+repage", "-background", "none", "-gravity", "north", "-splice", "0x34", "+gravity", `${dir}/body.png`]);
  await im("convert", [`${dir}/body.png`,
    "(", "-size", "60x60", "xc:none", "-fill", "#ffffffc0", "-draw", "ellipse 30,35 15,6 0,360", "-fill", "#fffbe8", "-draw", "ellipse 30,35 10,4 0,360", ")",
    "-composite", `${dir}/lid.png`, "-composite", `${dir}/open.png`]);
  const meta = {
    version: BALL_VERSION, still: rel("big.png"), open: rel("open.png"),
    frames: { still: rel("big.png"), l1: rel("tilt-9.png"), l2: rel("tilt-18.png"), r1: rel("tilt9.png"), r2: rel("tilt18.png") },
  };
  await fs.writeFile(metaFile, JSON.stringify(meta));
  return meta;
}

// The Poké Ball's sounds for a new agent, as in the games when a Pokémon is sent out: "throw" (the ball's
// whoosh), "shake" (a click on each rock of the wobble) and "open" (it bursts open; the games' "recall"
// sound, used for sending out too). The games'
// own (Gen 4/5) sounds, as Pokémon Essentials ships them, from two fan projects on GitHub pinned to a
// commit (Git LFS, so the media host; the second is the fallback). Made the soft cries' loudness, MP3.
// Your own sound wins: put throw.mp3 / shake.mp3 / open.mp3 in data/pokemon-agents/sfx/. Without a download, a
// synthesized stand-in (ffmpeg). Returns { throw?, open? } (none without ffmpeg).
const SFX_VERSION = 1;
const GAME_SFX_FROM = [
  "https://media.githubusercontent.com/media/gabebartolo-spec/pokemon-southern-cross/4fd1c4bea72f59fc477b99c8479672074f1f9c8c/game/Audio/SE",
  "https://media.githubusercontent.com/media/Kurokamori/Pokemon-Godot-Essentials/2a0ee58989b5f3f948c6532edd51b75e0f69a36e/assets/audio/se",
  "https://raw.githubusercontent.com/Kurokamori/Pokemon-Godot-Essentials/2a0ee58989b5f3f948c6532edd51b75e0f69a36e/assets/audio/se",
];
// The shake is a 0.17 s click, too short to measure loudness: a fixed lift instead.
const GAME_LEVEL = "loudnorm=I=-22:TP=-6:LRA=7,aresample=44100";
const GAME_SFX = {
  throw: { file: "Battle%20throw.ogg", level: GAME_LEVEL },
  shake: { file: "Battle%20ball%20shake.ogg", level: "volume=3dB,aresample=44100" },
  open: { file: "Battle%20recall.ogg", level: GAME_LEVEL },
};
const SFX = {
  throw: {
    src: [
      "aevalsrc='0.45*sin(2*PI*(600*t+1400*t*t))*exp(-((t-0.13)/0.07)^2) + 0.7*sin(2*PI*480*(t-0.36))*exp(-(t-0.36)*50)*gte(t,0.36) + 0.5*sin(2*PI*960*(t-0.36))*exp(-(t-0.36)*80)*gte(t,0.36) + 0.3*sin(2*PI*520*(t-0.55))*exp(-(t-0.55)*60)*gte(t,0.55)':s=44100:d=0.85",
      "anoisesrc=d=0.85:c=pink:a=0.6:r=44100,highpass=f=600,lowpass=f=3500,volume='exp(-((t-0.13)/0.08)^2)':eval=frame",
    ],
    mix: "lowpass=f=5000,loudnorm=I=-24:TP=-8:LRA=7,aresample=44100,afade=t=out:st=0.7:d=0.15",
  },
  shake: {
    src: [
      "aevalsrc='0.6*sin(2*PI*1800*t)*exp(-t*90) + 0.4*sin(2*PI*700*t)*exp(-t*60)':s=44100:d=0.15",
      "anoisesrc=d=0.15:c=white:a=0.4:r=44100,highpass=f=2000,volume='exp(-t*120)':eval=frame",
    ],
    mix: "volume=0.25",
  },
  open: {
    src: [
      "aevalsrc='0.7*sin(2*PI*(260*t+6000*t*t))*exp(-t*28)*lt(t,0.15) + 0.22*sin(2*PI*2093*(t-0.08))*exp(-(t-0.08)*5)*gte(t,0.08) + 0.2*sin(2*PI*2637*(t-0.15))*exp(-(t-0.15)*5)*gte(t,0.15) + 0.18*sin(2*PI*3136*(t-0.22))*exp(-(t-0.22)*5)*gte(t,0.22) + 0.15*sin(2*PI*4186*(t-0.29))*exp(-(t-0.29)*4.5)*gte(t,0.29)':s=44100:d=1.2",
      "anoisesrc=d=1.2:c=white:a=0.5:r=44100,bandpass=f=2500:width_type=o:w=2,volume='exp(-t*35)':eval=frame",
    ],
    mix: "lowpass=f=6500,aecho=0.8:0.5:60:0.25,loudnorm=I=-24:TP=-8:LRA=7,aresample=44100,afade=t=out:st=0.9:d=0.3",
  },
};

const ffmpegTo = async (args, out) => {
  const tmp = `${out}.part.mp3`;
  const r = await exec("ffmpeg", ["-y", "-loglevel", "error", ...args, "-codec:a", "libmp3lame", "-q:a", "4", tmp]).catch(() => null);
  return !!r && r.code === 0 && (await exec("mv", ["-f", tmp, out])).code === 0;
};

// The game's sound, downloaded from the first source that has it (an LFS pointer isn't audio, so
// ffmpeg turns it down and the next source is tried).
async function gameSfx(dir, name, out) {
  const ogg = `${dir}/${name}.part.ogg`;
  for (const from of GAME_SFX_FROM) {
    const r = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-o", ogg, `${from}/${GAME_SFX[name].file}`]).catch(() => null);
    if (r?.code === 0 && (await ffmpegTo(["-i", ogg, "-af", GAME_SFX[name].level], out))) { await exec("rm", ["-f", ogg]); return true; }
  }
  await exec("rm", ["-f", ogg]);
  return false;
}

export async function ensureSfx() {
  const dir = `${DATA}/sfx`;
  await fs.mkdir(dir, { recursive: true });
  const have = {};
  const at = (f) => fs.exists(`${dir}/${f}`).catch(() => false);
  for (const [name, { src, mix }] of Object.entries(SFX)) {
    const game = `game-${name}-${SFX_VERSION}.mp3`;
    const made = `made-${name}-${SFX_VERSION}.mp3`;
    if (await at(`${name}.mp3`)) have[name] = `${name}.mp3`;
    else if ((await at(game)) || (await gameSfx(dir, name, `${dir}/${game}`))) have[name] = game;
    else if ((await at(made)) || (await ffmpegTo([...src.flatMap((s) => ["-f", "lavfi", "-i", s]), "-filter_complex", `[0][1]amix=inputs=2:normalize=0,${mix}`], `${dir}/${made}`))) have[name] = made;
    if (have[name]) have[name] = `${DATA_REL}/sfx/${have[name]}`;
  }
  return have;
}
