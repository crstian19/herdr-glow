// Which Pokémon a new agent gets, and what the picker's search shows. Pure: no herdr imports.
import { NAMES, AVAILABLE, GENERATION_ENDS, HEIGHT_DM } from "./names.js";

const SHOWN = new Set(AVAILABLE);

export const isShown = (id) => SHOWN.has(id);

export const generationOf = (id) => GENERATION_ENDS.findIndex((end) => id <= end) + 1;

// Starts at the slot's own place in the list and walks on to the first one nobody uses yet.
// With every Pokémon taken, the slot's own one is shared. `off`: generations to leave out.
export function freePick(slotHash, used, off = []) {
  const pool = off.length ? AVAILABLE.filter((id) => !off.includes(generationOf(id))) : AVAILABLE;
  const start = slotHash % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const id = pool[(start + i) % pool.length];
    if (!used.has(id)) return id;
  }
  return pool[start];
}

// Dex numbers whose name contains the search, whose number starts with it ("25", "#025"),
// or whose generation it names ("gen 4", "g4").
export function matches(query) {
  const f = query.trim().toLowerCase().replace(/^#/, "");
  const gen = f.match(/^g(?:en(?:eration)?)?\s*(\d)$/)?.[1];
  if (gen) return AVAILABLE.filter((id) => generationOf(id) === Number(gen));
  const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const name = plain(f);
  const digits = f.replace(/^0+/, "");
  return AVAILABLE.filter((id) => plain(NAMES[id - 1].toLowerCase()).includes(name)
    || String(id) === digits
    || String(id).padStart(3, "0").startsWith(f));
}

// How much a sprite is blown up on the strip: doubled, as the original 151 are, unless that makes
// it taller than its real size allows; then drawn 1:1. Only whole steps: pixel art scaled in
// between comes out with uneven pixels. Up to 92px for Pokémon of a metre or more, 64px under a
// metre, 56px under 60cm. The ground line is 88px from the strip's top, so the tip of a wing or a
// crest may be cut by up to 4px: Giratina and Groudon, 90px doubled, aren't drawn smaller than
// Rhydon. PMDCollab already draws big Pokémon bigger, so this keeps that order instead of drawing
// every sheet with a big frame 1:1 (Wailord came out smaller than Pikachu). The visible height is
// in sheet pixels: frames carry a lot of padding, so the frame's own size says little.
export const MAX_SPRITE_HEIGHT = 92;
export const heightLimit = (metres) => (metres < 0.6 ? 56 : metres < 1 ? 64 : MAX_SPRITE_HEIGHT);
export const spriteScale = (visibleHeight, metres = 1) => (!(visibleHeight > 0) || visibleHeight * 2 <= heightLimit(metres) ? 2 : 1);
export const heightOf = (id) => (HEIGHT_DM[id - 1] ?? 10) / 10;
