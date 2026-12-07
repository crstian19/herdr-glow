// Scenery behind the strip: a band of a real route from each game, Red/Blue to Emerald. Like the
// sprites, nothing ships with the mod: on first use a scene's map is downloaded from VGMaps
// (vgmaps.com, the maps by their makers), and ImageMagick cuts one band out of it, doubles it
// pixel for pixel, and repeats it (mirrored every other time) wide enough for any window.
import { exec, appHome } from "herdr";
import * as fs from "fs/promises";
import { DATA_REL, imageMagick } from "./sprites.js";

const DIR = `${DATA_REL}/scenes`;
const VGMAPS = "https://www.vgmaps.com/Atlas";
const SCALE = 2; // each map pixel is 2×2 here: the Pokémon are about one tree tall, as in the games
const WIDTH = 3840; // drawn width; the strip shows its left part
// Bump when the recipe changes, so old scenes are rebuilt.
const VERSION = 2;

// The games, oldest first. Each has one or more scenes: [route, atlas, file, crop "WxH+X+Y"].
// The crops are bands near a route's foot with no map markers in them.
export const GAMES = [
  { id: "rb", label: "Red/Blue", scenes: [
    ["Route 3", "GB-GBC", "Pokemon-Red,Green(J)&BlueVersions-Route3(Unmarked).png", "1136x64+0+64"],
  ] },
  { id: "yellow", label: "Yellow", scenes: [
    ["Route 3", "GB-GBC", "Pokemon-YellowVersion-Route3.png", "1128x64+505+488"],
  ] },
  { id: "gs", label: "Gold/Silver", scenes: [
    ["Route 38", "GB-GBC", "Pokemon-Gold&SilverVersions-Johto-Route38.png", "636x60+432+380"],
  ] },
  { id: "crystal", label: "Crystal", scenes: [
    ["Route 29", "GB-GBC", "Pokemon-CrystalVersion-Johto-Route29.png", "862x60+449+372"],
  ] },
  { id: "rs", label: "Ruby/Sapphire", scenes: [
    ["Route 103", "GBA", "Pokemon-Ruby&SapphireVersions-Route103(Unmarked).png", "1280x64+0+256"],
    ["Route 116", "GBA", "Pokemon-Ruby&SapphireVersions-Route116(Unmarked).png", "1600x64+0+256"],
  ] },
  { id: "frlg", label: "FireRed/LeafGreen", scenes: [
    ["Route 3", "GBA", "Pokemon-FireRed&LeafGreenVersions-Route03.png", "1392x64+0+192"],
    ["Route 22", "GBA", "Pokemon-FireRed&LeafGreenVersions-Route22.png", "816x64+0+128"],
  ] },
  { id: "emerald", label: "Emerald", scenes: [
    ["Route 117", "GBA", "Pokemon-EmeraldVersion-Route117.png", "960x64+0+256"],
    ["Route 118", "GBA", "Pokemon-EmeraldVersion-Route118.png", "1280x64+0+256"],
  ] },
];

// Every scene, flat: { key, game, label, route, url, crop, w, h, path }.
export const SCENES = GAMES.flatMap((g) => g.scenes.map(([route, atlas, file, crop], i) => {
  const [w, h] = crop.split("+")[0].split("x").map(Number);
  const key = `${g.id}-${i}`;
  return {
    key, game: g.id, label: g.label, route, crop,
    url: `${VGMAPS}/${atlas}/${encodeURIComponent(file)}`,
    w: WIDTH, h: h * SCALE,
    path: `${DIR}/${key}-v${VERSION}.png`,
  };
}));

// The shared choice ("pokemon-agents.scene"): "off" (the default here, a local change), "shuffle"
// (a new scene every SHUFFLE_MS, through every game), or a game id (its scenes take turns the same way).
export const SHUFFLE_MS = 20 * 60 * 1000;
export const sceneChoiceOf = (v) => (v === "shuffle" || GAMES.some((g) => g.id === v) ? v : "off");

// The scene showing now for a choice, or null for "off".
export function sceneFor(choice, now = Date.now()) {
  const c = sceneChoiceOf(choice);
  if (c === "off") return null;
  const pool = c === "shuffle" ? SCENES : SCENES.filter((s) => s.game === c);
  return pool[Math.floor(now / SHUFFLE_MS) % pool.length];
}

// Makes a scene's picture if it isn't there yet; resolves with its path (relative to the app home).
export async function ensureScene(scene) {
  const dir = `${appHome()}/${DIR}`;
  const out = `${appHome()}/${scene.path}`;
  if (await fs.exists(out).catch(() => false)) return scene.path;
  const tools = await imageMagick();
  if (!tools) throw new Error("ImageMagick not found");
  await fs.mkdir(dir, { recursive: true });
  const src = `${dir}/${scene.key}.part-src.png`;
  const part = `${out}.part.png`;
  try {
    const dl = await exec("curl", ["-sfL", "--retry", "2", "--connect-timeout", "10", "-A", "Mozilla/5.0", "-o", src, scene.url]);
    if (dl.code !== 0) throw new Error(`download failed (curl ${dl.code})`);
    const [cmd, ...pre] = tools.convert;
    const r = await exec(cmd, [
      ...pre, src,
      "-crop", scene.crop, "+repage",
      "-filter", "point", "-resize", `${SCALE * 100}%`,
      "-modulate", "100,85",
      "(", "+clone", "-flop", ")", "+append",
      "-write", "mpr:band", "+delete",
      "-size", `${WIDTH}x${scene.h}`, "tile:mpr:band",
      part,
    ]);
    if (r.code !== 0) throw new Error(r.stderr.trim() || `${cmd} failed`);
    const mv = await exec("mv", ["-f", part, out]);
    if (mv.code !== 0) throw new Error("couldn't save the scene");
    return scene.path;
  } finally {
    await exec("rm", ["-f", src, part]).catch(() => null);
  }
}
