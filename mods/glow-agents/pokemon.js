// The agent's Pokémon from the pokemon-agents strip, in place of its program icon (adapted from
// SaifHarding's pokemon-agents-list): its PMDCollab portrait with a face for its status, else its
// menu icon. The strip owns the shared state: "pokemon-agents" (pane -> dex number),
// "pokemon-agents.portraits" (dex number -> the faces it has) and "pokemon-agents.icons" (ready).
// Without the strip, or for an agent it hasn't named, there is no Pokémon and the icon stays.

// The face an agent's status shows; a Pokémon without that face shows Normal.
export const FACE = { working: "Determined", blocked: "Worried", done: "Happy" };

const pad = (id) => String(id).padStart(4, "0");
const LAST_DEX = 1025;

export function pokemonOf(a, strip, portraits, iconsReady) {
  const id = a?.pane ? strip?.panes?.[a.pane] : null;
  if (!Number.isInteger(id) || id < 1 || id > LAST_DEX) return null;
  const have = portraits?.[id];
  if (Array.isArray(have) && have.length) {
    const want = FACE[a.status] ?? "Normal";
    const face = have.includes(want) ? want : have.includes("Normal") ? "Normal" : have[0];
    return { kind: "portrait", path: `data/pokemon-agents/portraits/${pad(id)}/${face}.png` };
  }
  return iconsReady ? { kind: "icon", path: `data/pokemon-agents/icons/${id}.png` } : null;
}

// True when the active layout has the pokemon-agents strip: its shared state outlives the strip
// (saved picks, fetched portraits), so the faces follow the layout, not the state.
export function hasStrip(node) {
  if (!node || typeof node !== "object") return false;
  if (node.content?.mod === "pokemon-agents" || node.mod === "pokemon-agents") return true;
  return Array.isArray(node.children) && node.children.some(hasStrip);
}
