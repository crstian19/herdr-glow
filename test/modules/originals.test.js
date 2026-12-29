import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { add } from "../../tools/modules/install.mjs";
import { addPreset, removePreset } from "../../tools/modules/preset.mjs";
import { remove } from "../../tools/modules/uninstall.mjs";
import { contextFor, fakeApp, homeWith, layout, put, repoWith, snapshot } from "./kit.js";

const repo = repoWith();
const MAIN = "mods/meter/main.js";
const LOOK = "layouts/look.json";
const THEME = "themes/look.json";
const ORIGINALS = "data/herdr-modules-originals";
const base = (more = {}) => homeWith({ "layouts/mine.json": layout("main"), "keys.json": { global: { f5: "tab.new" } }, ...more });
const read = (home, rel) => readFileSync(join(home, rel), "utf8");
const withoutRecord = ({ "data/herdr-modules.json": _record, ...files }) => files;
const shipped = (rel) => readFileSync(join(repo, rel), "utf8");

test("adding a preset again keeps a layout and a theme changed since, and says so", async () => {
  const home = base();
  const context = contextFor(repo, home);
  await addPreset(context, "look");
  await add(context, ["strip"], { layout: "look" });
  put(home, THEME, { background: "#ffffff" });
  const before = [read(home, LOOK), read(home, THEME)];
  const lines = await addPreset(context, "look");
  assert.deepEqual([read(home, LOOK), read(home, THEME)], before);
  for (const rel of [LOOK, THEME]) assert.ok(lines.includes(`${rel} has changed since it was installed; kept yours`), rel);
});

test("files identical to the preset's that were already there stay after remove", async () => {
  const home = base({ [LOOK]: shipped(LOOK), [THEME]: shipped(THEME), [MAIN]: shipped(MAIN) });
  const before = snapshot(home);
  const context = contextFor(repo, home);
  await addPreset(context, "look");
  await addPreset(context, "look");
  await removePreset(context, "look");
  assert.deepEqual(withoutRecord(snapshot(home)), before);
});

test("a mod file of yours comes back after several adds and updates", async () => {
  const fresh = repoWith();
  const home = base({ [MAIN]: "my own meter\n" });
  const before = snapshot(home);
  const context = contextFor(fresh, home);
  await add(context, ["meter"]);
  assert.equal(read(home, MAIN), readFileSync(join(fresh, MAIN), "utf8"));
  put(fresh, MAIN, "newer\n");
  await add(context, ["meter"]);
  await add(context, ["meter"]);
  rmSync(join(fresh, MAIN));
  await add(context, ["meter"]);
  assert.equal(read(home, MAIN), "my own meter\n");
  put(fresh, MAIN, "newest\n");
  await add(context, ["meter"]);
  await remove(context, ["meter"]);
  assert.deepEqual(withoutRecord(snapshot(home)), before);
  assert.ok(!existsSync(join(home, ORIGINALS)));
});

test("a remove that fails half way keeps the original, and the next one brings it back", async () => {
  const home = base({ [MAIN]: "my own meter\n" });
  const before = snapshot(home);
  const context = contextFor(repo, home);
  await add(context, ["meter"]);
  const installed = snapshot(home);
  chmodSync(join(home, "mods/meter"), 0o555);
  await assert.rejects(remove(context, ["meter"]));
  chmodSync(join(home, "mods/meter"), 0o755);
  assert.deepEqual(snapshot(home), installed);
  const broken = contextFor(repo, home, fakeApp(home, { errorAfterWrite: "layout: broken" }));
  await assert.rejects(remove(broken, ["meter"]), /rolled back/);
  assert.deepEqual(snapshot(home), installed);
  await remove(context, ["meter"]);
  assert.deepEqual(withoutRecord(snapshot(home)), before);
});

test("a lost copy of an original leaves your file where it is", async () => {
  const home = base({ [MAIN]: "my own meter\n" });
  const context = contextFor(repo, home);
  await add(context, ["meter"]);
  rmSync(join(home, ORIGINALS), { recursive: true });
  const lines = await remove(context, ["meter"]);
  assert.ok(existsSync(join(home, MAIN)));
  assert.ok(lines.includes(`the copy of your ${MAIN} is gone; left as it is`));
});
