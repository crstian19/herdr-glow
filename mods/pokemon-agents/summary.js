// The numbers the PC shows, worked out from the save. Pure.
import { generationOf } from "./pick.js";
import { REGIONS, TYPES, typesOf, speciesIn } from "./dex.js";
import { dayKey, levelOf, paneOf, wantsGen } from "./progress.js";

export function duration(ms) {
  const min = Math.round((ms || 0) / 60000);
  if (!ms) return "—";
  if (min < 1) return "<1m";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}h ${min % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dateOf = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
export function ago(ms, now) {
  const min = Math.floor((now - ms) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}h ago`;
  return `${Math.floor(min / 1440)}d ago`;
}

// The last `n` days, oldest first.
export function lastDays(save, n, now) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (n - 1 - i));
    return { label: `${d.getDate()} ${MONTHS[d.getMonth()]}`, value: save.days[dayKey(d.getTime())] ?? 0 };
  });
}

const SORTS = {
  recent: (a, b) => (b.mon.out ?? b.mon.met.at) - (a.mon.out ?? a.mon.met.at),
  level: (a, b) => b.mon.xp - a.mon.xp,
  dex: (a, b) => a.mon.id - b.mon.id,
};
export const SORT_LABELS = [["recent", "Recent"], ["level", "Level"], ["dex", "Number"]];
// Your Pokémon: the ones with an agent, strongest first, and the ones in the box.
export function roster(save, sort = "recent") {
  const at = Object.fromEntries(Object.entries(save.panes).map(([pane, uid]) => [uid, pane]));
  const all = Object.entries(save.mons).map(([uid, mon]) => ({ uid, mon, pane: at[uid] ?? null }));
  return { team: all.filter((m) => m.pane).sort(SORTS.level), box: all.filter((m) => !m.pane).sort(SORTS[sort] ?? SORTS.recent) };
}

export const strongest = (save, n) => Object.entries(save.mons).map(([uid, mon]) => ({ uid, mon })).sort((a, b) => b.mon.xp - a.mon.xp).slice(0, n);

// Only the regions whose generation is on.
export const regionsOn = (save) => REGIONS.map((r, i) => ({ ...r, gen: i + 1 })).filter((r) => wantsGen(save, r.gen));

export const dexByRegion = (save) => REGIONS.map((r, i) => {
  const all = speciesIn(i + 1);
  return { name: r.name, gen: i + 1, seen: all.filter((id) => save.dex[id]).length, total: all.length };
});

export function turnsByType(save) {
  const sum = new Map(TYPES.map((t) => [t.id, 0]));
  for (const m of Object.values(save.mons)) for (const t of typesOf(m.id)) sum.set(t.id, sum.get(t.id) + m.xp);
  return TYPES.map((t) => ({ ...t, value: sum.get(t.id) })).filter((t) => t.value > 0).sort((a, b) => b.value - a.value);
}

const HOW = { agent: "Joined with a new agent", egg: "Hatched from an egg", champion: "Came for your title", chosen: "Chosen by you" };
export const originOf = (m) => HOW[m.met.how] ?? HOW.agent;
export const regionOf = (id) => REGIONS[generationOf(id) - 1].name;
export { levelOf, paneOf };
