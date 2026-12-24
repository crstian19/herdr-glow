// Which ball a Pokémon came in: always the same one, worked out from how you met it. Pure.
import { isLegend, typesOf } from "./dex.js";
import { hash } from "./progress.js";

// PokeAPI's item icon for each is `<key>-ball.png`.
export const BALLS = {
  poke: "Poké Ball", great: "Great Ball", ultra: "Ultra Ball", master: "Master Ball", premier: "Premier Ball",
  luxury: "Luxury Ball", timer: "Timer Ball", repeat: "Repeat Ball", quick: "Quick Ball", dusk: "Dusk Ball",
  dive: "Dive Ball", net: "Net Ball", nest: "Nest Ball", heal: "Heal Ball", cherish: "Cherish Ball",
  dream: "Dream Ball", beast: "Beast Ball", safari: "Safari Ball", sport: "Sport Ball", park: "Park Ball",
  friend: "Friend Ball", love: "Love Ball", moon: "Moon Ball", heavy: "Heavy Ball", fast: "Fast Ball",
  level: "Level Ball", lure: "Lure Ball",
};

// Out of 100. The rest of the time it's one that suits its type or the hour, when there is one.
const LUCKY_MASTER = 3;
const PLAIN = 50;
const COMMON = [
  ...Array(8).fill("poke"), ...Array(5).fill("great"), ...Array(3).fill("ultra"),
  "premier", "luxury", "timer", "repeat", "safari", "park", "level",
];
const BY_TYPE = {
  Normal: ["friend", "level"], Fighting: ["sport"], Flying: ["fast"], Poison: ["nest"], Ground: ["heavy", "safari"],
  Rock: ["heavy"], Bug: ["net", "nest"], Ghost: ["dusk", "moon"], Steel: ["heavy"], Fire: ["repeat", "sport"],
  Water: ["dive", "lure", "net"], Grass: ["nest", "safari"], Electric: ["quick", "fast"], Psychic: ["heal", "moon"],
  Ice: ["premier", "dive"], Dragon: ["beast", "ultra"], Dark: ["dusk"], Fairy: ["love", "heal", "moon"],
};
const isDark = (at) => { const h = new Date(at).getHours(); return h >= 22 || h < 6; };

export function ballFor(uid, { id, met = {}, shiny, was }) {
  const seed = was ?? uid; // its number before this game was shared, so its ball stays the same
  const first = met.id ?? id;
  if (met.how === "champion" || isLegend(first)) return "master";
  if (shiny) return "cherish";
  if (met.how === "egg") return "dream";
  const luck = hash(`${seed}:ball`) % 100;
  if (luck < LUCKY_MASTER) return "master";
  const pick = (list) => list[hash(`${seed}:which`) % list.length];
  const special = [...(met.at && isDark(met.at) ? ["dusk"] : []), ...typesOf(first).flatMap((t) => BY_TYPE[t.name])];
  return pick(luck < LUCKY_MASTER + PLAIN || !special.length ? COMMON : special);
}
