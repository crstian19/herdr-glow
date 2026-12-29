import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

export const FIXTURES = join(import.meta.dirname, "fixtures");
export const layout = (name) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));

export const manifest = (places, more = {}) => ({
  title: "Title", description: "Description.", default: Object.keys(places)[0], places, keys: {},
  needs: [], optional: [], runs: [], reads: [], writes: [], network: [], ...more,
});

export const MODULES = {
  meter: manifest({ side: { props: {}, size: { px: 300 } }, status: { props: { part: "status" }, size: { px: 150 } }, popup: {} },
    { keys: { "ctrl-shift-g": { side: "layout.toggle:{block}", popup: "mod.open:meter" } } }),
  lists: manifest({ left: { props: {}, size: { weight: 1 } }, agents: { props: {} } }),
  strip: manifest({ bottom: { props: {}, size: { px: 112 } }, top: { props: { role: "top" }, size: { px: 30 } } }),
  bar: manifest({ tabs: { props: {} } }, { keys: { "ctrl-shift-s": "bar.files" } }),
  head: manifest({ header: { props: {} } }),
  notes: manifest({ toast: {} }),
  cap: manifest({ header: { props: {} } }),
  bell: manifest({ toast: {} }),
};

export function put(root, rel, data) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`);
}

export function repoWith(modules = MODULES) {
  const repo = mkdtempSync(join(tmpdir(), "modules-repo-"));
  for (const [name, spec] of Object.entries(modules)) {
    put(repo, `mods/${name}/mod.json`, { place: "none" });
    put(repo, `mods/${name}/main.js`, `export const name = "${name}";\n`);
    put(repo, `mods/${name}/module.json`, spec);
  }
  put(repo, "themes/look.json", { background: "#000000" });
  put(repo, "layouts/look.json", layout("herdr-glow"));
  put(repo, "keys.json", { "layout:look": { f1: "app.help", "ctrl-shift-s": "bar.files" } });
  put(repo, "presets/look.json", { theme: "look", layout: "look", keys: "keys.json", modules: ["bar", "meter"] });
  return repo;
}

export function homeWith(files = {}) {
  const home = join(mkdtempSync(join(tmpdir(), "modules-home-")), "herdr-app");
  mkdirSync(home);
  for (const [rel, data] of Object.entries(files)) put(home, rel, data);
  return home;
}

export function snapshot(home) {
  const files = readdirSync(home, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory());
  return Object.fromEntries(files.map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return [relative(home, path), readFileSync(path, "utf8")];
  }).sort(([a], [b]) => a.localeCompare(b)));
}

export function fakeApp(home, { shown = "mine", errorAfterWrite = null } = {}) {
  const calls = [];
  let layoutShown = shown, checks = 0;
  return {
    calls,
    status: () => (layoutShown ? { layout: layoutShown, errors: errorAfterWrite && checks > 0 ? [errorAfterWrite] : [] } : null),
    settle: async () => { checks += 1; },
    run(command, args) {
      calls.push([command, args]);
      if (command === "layout.clone") {
        cpSync(join(home, "layouts", `${args.name}.json`), join(home, "layouts", `${args.as}.json`));
        layoutShown = args.as;
      }
      if (command === "layout.switch") layoutShown = args.name;
    },
  };
}

export const contextFor = (repo, home, app = fakeApp(home), more = {}) => ({ repo, home, app, now: () => new Date(0), which: () => true, ...more });
