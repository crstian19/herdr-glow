// What a species is: its types, what it evolves into, and which regions and medals exist. Pure.
import { AVAILABLE, GENERATION_ENDS } from "./names.js";
import { isShown, generationOf } from "./pick.js";
import { EVOLVES, TYPE_IDS, LEGENDS } from "./species.js";

export const TYPES = [
  ["Normal", "#9fa19f"], ["Fighting", "#ff8000"], ["Flying", "#81b9ef"], ["Poison", "#a55fd0"],
  ["Ground", "#b9774a"], ["Rock", "#afa981"], ["Bug", "#91a119"], ["Ghost", "#8a5a8a"],
  ["Steel", "#60a1b8"], ["Fire", "#e62829"], ["Water", "#2980ef"], ["Grass", "#3fa129"],
  ["Electric", "#fac000"], ["Psychic", "#ef4179"], ["Ice", "#3dcef3"], ["Dragon", "#5060e1"],
  ["Dark", "#6b5a5a"], ["Fairy", "#ef70ef"],
].map(([name, color], i) => ({ id: i + 1, name, color }));

export const typesOf = (id) => (TYPE_IDS[id - 1] ?? []).map((t) => TYPES[t - 1]);
export const isLegend = (id) => LEGENDS.has(id);

// What it can evolve into, [[dex number, level], ...]. A form with no sprite is stepped over to the
// one after it, if that one can be shown.
export function evolutionsOf(id) {
  return (EVOLVES[id] ?? []).flatMap((next) => (isShown(next[0]) ? [next] : evolutionsOf(next[0])));
}
export const isFinal = (id) => evolutionsOf(id).length === 0;

export const LEGENDARY = AVAILABLE.filter((id) => LEGENDS.has(id));

const PARENT = new Map(AVAILABLE.flatMap((id) => evolutionsOf(id).map(([next, level]) => [next, { id, level }])));

// First stages among the generations `wants(gen)` keeps. A Pokémon whose baby came in a later,
// unwanted generation joins as itself (Pikachu without Johto's Pichu).
export function basesFor(wants) {
  return AVAILABLE.filter((id) => {
    if (LEGENDS.has(id) || !wants(generationOf(id))) return false;
    const before = PARENT.get(id);
    const from = before && generationOf(before.id);
    return !before || (from > generationOf(id) && !wants(from));
  });
}

// Who can join with everything on: first stages, never a legendary (those come with a region's title).
export const BASES = basesFor(() => true);

// The line a species belongs to, first stage first: [[id], [id, ...], ...].
export function lineOf(id) {
  let root = id;
  while (PARENT.has(root)) root = PARENT.get(root).id;
  const line = [];
  for (let stage = [{ id: root, level: 0 }]; stage.length;) {
    line.push(stage);
    stage = stage.flatMap((s) => evolutionsOf(s.id).map(([next, level]) => ({ id: next, level })));
  }
  return line;
}

export const speciesIn = (gen) => AVAILABLE.filter((id) => generationOf(id) === gen);

// Each region's eight medals, in the games' order. `art` is PokeAPI's badge number; Alola has no
// gyms, so its medals are the Z-Crystals of its trials (item icons).
const badges = (first, names) => names.map((name, i) => ({ name: `${name} Badge`, art: `badges/${first + i}` }));
const picked = (list) => list.map(([art, name]) => ({ name, art: `badges/${art}` }));
export const REGIONS = [
  { name: "Kanto", medals: badges(1, ["Boulder", "Cascade", "Thunder", "Rainbow", "Soul", "Marsh", "Volcano", "Earth"]) },
  { name: "Johto", medals: badges(9, ["Zephyr", "Hive", "Plain", "Fog", "Storm", "Mineral", "Glacier", "Rising"]) },
  { name: "Hoenn", medals: badges(17, ["Stone", "Knuckle", "Dynamo", "Heat", "Balance", "Feather", "Mind", "Rain"]) },
  { name: "Sinnoh", medals: badges(25, ["Coal", "Forest", "Cobble", "Fen", "Relic", "Mine", "Icicle", "Beacon"]) },
  { name: "Unova", medals: picked([[33, "Trio Badge"], [34, "Basic Badge"], [36, "Insect Badge"], [37, "Bolt Badge"], [38, "Quake Badge"], [39, "Jet Badge"], [40, "Freeze Badge"], [41, "Legend Badge"]]) },
  { name: "Kalos", medals: badges(43, ["Bug", "Cliff", "Rumble", "Plant", "Voltage", "Fairy", "Psychic", "Iceberg"]) },
  { name: "Alola", medals: ["Normalium", "Fightinium", "Waterium", "Firium", "Grassium", "Rockium", "Electrium", "Ghostium"].map((n) => ({ name: `${n} Z`, art: `items/${n.toLowerCase()}-z--bag` })) },
  { name: "Galar", medals: picked([[51, "Grass Badge"], [52, "Water Badge"], [53, "Fire Badge"], [54, "Fighting Badge"], [56, "Fairy Badge"], [57, "Rock Badge"], [59, "Dark Badge"], [60, "Dragon Badge"]]) },
  { name: "Paldea", medals: badges(70, ["Bug", "Grass", "Electric", "Water", "Normal", "Ghost", "Psychic", "Ice"]) },
];
if (REGIONS.length !== GENERATION_ENDS.length) throw new Error("one region per generation");

// Turns finished by a region's Pokémon that win each of its medals. All eight: Champion.
export const MEDAL_TURNS = [10, 25, 50, 100, 175, 275, 400, 600];
