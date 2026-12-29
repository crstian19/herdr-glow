import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { main } from "../../tools/modules/cli.mjs";
import { list, status } from "../../tools/modules/info.mjs";
import { add } from "../../tools/modules/install.mjs";
import { manifestOf } from "../../tools/modules/manifest.mjs";
import { addPreset, removePreset } from "../../tools/modules/preset.mjs";
import { remove } from "../../tools/modules/uninstall.mjs";
import { contextFor, fakeApp, homeWith, layout, put, repoWith, snapshot } from "./kit.js";

const repo = repoWith();
const MINE = "layouts/mine.json";
const mine = () => homeWith({ [MINE]: layout("main"), "keys.json": { global: { f5: "tab.new" } } });
const read = (home, rel) => JSON.parse(readFileSync(join(home, rel), "utf8"));
const kept = (home, rel) => readFileSync(join(`${home}-backups`, "1970-01-01T00-00-00-000Z", rel), "utf8");
const withoutRecord = ({ "data/herdr-modules.json": _record, ...files }) => files;

test("add copies the module, places it and binds its key; remove gives back the same bytes", async () => {
  const home = mine();
  const before = snapshot(home);
  const context = contextFor(repo, home);
  await add(context, ["meter", "strip"]);
  assert.ok(existsSync(join(home, "mods/meter/main.js")));
  assert.equal(read(home, "keys.json").global["ctrl-shift-g"], "layout.toggle:meter");
  assert.equal(kept(home, MINE), before[MINE]);
  assert.deepEqual(status(context), ["meter: mine, side: in the layout", "strip: mine, bottom: in the layout"]);
  await remove(context, ["meter", "strip"]);
  assert.deepEqual(withoutRecord(snapshot(home)), before);
});

test("remove gives back what was there in any order", async () => {
  const home = mine();
  const before = read(home, MINE);
  const context = contextFor(repo, home);
  await add(context, ["meter"]);
  await add(context, ["strip"]);
  await remove(context, ["meter"]);
  await remove(context, ["strip"]);
  assert.deepEqual(read(home, MINE), before);
});

test("add twice is add once", async () => {
  const home = mine();
  const context = contextFor(repo, home);
  await add(context, ["meter", "bar"]);
  const once = snapshot(home);
  const lines = await add(context, ["meter", "bar"]);
  assert.deepEqual(snapshot(home), once);
  assert.deepEqual(lines, ["meter is already in mine", "bar is already in mine"]);
});

test("two modules that take the same slot leave in any order, even after adding one again", async () => {
  const home = mine();
  const before = read(home, MINE);
  const context = contextFor(repo, home);
  for (const name of ["bell", "notes", "bell"]) await add(context, [name]);
  await remove(context, ["notes"]);
  assert.equal(read(home, MINE).toast, "bell");
  await remove(context, ["bell"]);
  assert.deepEqual(read(home, MINE), before);
});

test("a module in two places keeps its folder and its key until both are gone", async () => {
  const home = mine();
  const context = contextFor(repo, home);
  await add(context, ["meter"]);
  await add(context, ["meter"], { place: "popup" });
  await remove(context, ["meter"], { place: "side" });
  assert.ok(existsSync(join(home, "mods/meter/main.js")));
  await remove(context, ["meter"]);
  assert.ok(!existsSync(join(home, "mods/meter")));
  assert.deepEqual(read(home, "keys.json"), { global: { f5: "tab.new" } });
});

test("a key in use is reported with how to bind it by hand", async () => {
  const home = mine();
  put(home, "keys.json", { global: { "ctrl-shift-g": "tab.new" } });
  const lines = await add(contextFor(repo, home), ["meter"]);
  assert.ok(lines.some((line) => line.includes("was left alone")));
  assert.ok(lines.some((line) => line.includes(`"<key>": "layout.toggle:meter"`)));
  assert.equal(read(home, "keys.json").global["ctrl-shift-g"], "tab.new");
});

test("--no-keys binds nothing", async () => {
  const home = mine();
  await add(contextFor(repo, home), ["meter"], { noKeys: true });
  assert.deepEqual(read(home, "keys.json"), { global: { f5: "tab.new" } });
});

test("--dry-run writes nothing, for add, remove and presets", async () => {
  const home = mine();
  const before = snapshot(home);
  const dry = contextFor(repo, home, fakeApp(home), { dryRun: true });
  const lines = await add(dry, ["meter"]);
  assert.ok(lines.includes(`would write ${MINE}`));
  await addPreset(dry, "look");
  assert.deepEqual(snapshot(home), before);
  assert.ok(!existsSync(`${home}-backups`));
  await add(contextFor(repo, home), ["meter"]);
  const installed = snapshot(home);
  await remove(dry, ["meter"]);
  assert.deepEqual(snapshot(home), installed);
  assert.deepEqual(dry.app.calls, []);
});

test("files the person edited are kept in the backup and reported", async () => {
  const home = mine();
  const context = contextFor(repo, home);
  await add(context, ["meter"]);
  put(home, "mods/meter/main.js", "mine\n");
  put(home, "mods/meter/notes.txt", "also mine\n");
  assert.deepEqual(status(context).slice(1), ["edited or missing: mods/meter/main.js"]);
  const lines = await remove({ ...context, now: () => new Date(1000) }, ["meter"]);
  assert.ok(lines.includes("you had edited mods/meter/main.js; your copy is in the backup"));
  assert.equal(readFileSync(join(`${home}-backups`, "1970-01-01T00-00-01-000Z", "mods/meter/main.js"), "utf8"), "mine\n");
  assert.equal(readFileSync(join(home, "mods/meter/notes.txt"), "utf8"), "also mine\n");
});

test("adding again brings the module up to date and says what it replaced", async () => {
  const fresh = repoWith();
  const home = mine();
  const context = contextFor(fresh, home);
  put(fresh, "mods/meter/old.js", "old\n");
  put(fresh, "mods/meter/herdr.d.ts", "types\n");
  put(fresh, "mods/meter/jsconfig.json", {});
  await add(context, ["meter"]);
  put(home, "mods/meter/main.js", "mine\n");
  unlinkSync(join(fresh, "mods/meter/old.js"));
  const lines = await add({ ...context, now: () => new Date(1000) }, ["meter"]);
  assert.ok(lines.includes("you had edited mods/meter/main.js; your copy is in the backup"));
  assert.equal(readFileSync(join(`${home}-backups`, "1970-01-01T00-00-01-000Z", "mods/meter/main.js"), "utf8"), "mine\n");
  assert.ok(!existsSync(join(home, "mods/meter/old.js")));
  assert.ok(!existsSync(join(home, "mods/meter/herdr.d.ts")) && !existsSync(join(home, "mods/meter/jsconfig.json")));
});

test("a shipped mod is never replaced", async () => {
  const home = mine();
  put(home, "installed.json", { meter: {} });
  await assert.rejects(add(contextFor(repo, home), ["meter"]), /Herdr ships a mod called meter/);
});

test("a shipped layout is refused, and cloned with --clone", async () => {
  const home = mine();
  put(home, "installed.json", { "layout:mine": {} });
  const before = snapshot(home);
  const app = fakeApp(home);
  await assert.rejects(add(contextFor(repo, home, app), ["meter"]), /ships, so it is read-only.*--clone/);
  assert.deepEqual(snapshot(home), before);
  await add(contextFor(repo, home, app), ["meter"], { clone: true });
  assert.deepEqual(app.calls, [["layout.clone", { name: "mine", as: "mine-modules" }]]);
  assert.equal(snapshot(home)[MINE], before[MINE]);
  assert.ok(JSON.stringify(read(home, "layouts/mine-modules.json")).includes("meter"));
});

test("errors after a change roll it back", async () => {
  const home = mine();
  const before = snapshot(home);
  const app = fakeApp(home, { errorAfterWrite: "layout: broken" });
  await assert.rejects(add(contextFor(repo, home, app), ["meter"]), /rolled back:\n"layout: broken"/);
  assert.deepEqual(snapshot(home), before);
});

test("without Herdr running the layout has to be named", async () => {
  const home = mine();
  const closed = contextFor(repo, home, fakeApp(home, { shown: null }));
  await assert.rejects(add(closed, ["meter"]), /--layout/);
  await add(closed, ["meter"], { layout: "mine" });
  assert.ok(existsSync(join(home, "mods/meter/module.json")));
});

const BAD = ["../meter", "meter/..", "..", "/etc", "nope", ""];

test("only the repo's own modules are installed or removed", async () => {
  const home = mine();
  const before = snapshot(home);
  for (const name of BAD) {
    await assert.rejects(add(contextFor(repo, home), [name]), /there is no module/, name);
    await assert.rejects(remove(contextFor(repo, home), [name]), /not installed by this tool/, name);
  }
  await assert.rejects(add(contextFor(repo, home), ["meter"], { layout: "../mine" }), /not a layout name/);
  await assert.rejects(addPreset(contextFor(repo, home), "../look"), /no preset/);
  assert.deepEqual(snapshot(home), before);
});

test("a link out of the home is never followed", async () => {
  const home = mine();
  const outside = homeWith({ "main.js": "theirs\n" });
  put(home, "mods/.keep", "");
  symlinkSync(outside, join(home, "mods/meter"));
  await assert.rejects(add(contextFor(repo, home), ["meter"]), /link that leaves/);
  assert.deepEqual(snapshot(outside), { "main.js": "theirs\n" });
});

test("a missing needed program stops add, a missing optional one is only said", async () => {
  const tools = repoWith({ meter: { ...manifestOf(repo, "meter"), needs: ["node"], optional: ["gh"] } });
  const home = mine();
  await assert.rejects(add(contextFor(tools, home, fakeApp(home), { which: () => false }), ["meter"]), /needs node/);
  const lines = await add(contextFor(tools, home, fakeApp(home), { which: (p) => p === "node" }), ["meter"]);
  assert.ok(lines.includes("meter: optional programs not found: gh"));
});

test("the preset installs its theme, layout, modules and keys, and takes them out again", async () => {
  const home = mine();
  const before = snapshot(home);
  const app = fakeApp(home);
  const context = contextFor(repo, home, app);
  await addPreset(context, "look");
  assert.deepEqual(read(home, "keys.json")["layout:look"], { f1: "app.help", "ctrl-shift-s": "bar.files" });
  assert.deepEqual(app.calls, [["layout.switch", { name: "look" }]]);
  await add(context, ["strip"]);
  await removePreset(context, "look");
  assert.deepEqual(app.calls.at(-1), ["layout.switch", { name: "main" }]);
  assert.deepEqual(withoutRecord(snapshot(home)), before);
});

test("a module the preset layout shows keeps its folder", async () => {
  const home = mine();
  const context = contextFor(repo, home);
  await addPreset(context, "look");
  put(home, "layouts/look.json", { ...read(home, "layouts/look.json"), toast: "bar" });
  const lines = await remove(context, ["bar"]);
  assert.ok(lines.includes("mods/bar is kept: the layout look still shows it"));
});

test("the preset never replaces a layout of yours", async () => {
  const home = mine();
  put(home, "layouts/look.json", { id: "mine" });
  await assert.rejects(addPreset(contextFor(repo, home), "look"), /your own layouts\/look\.json/);
});

test("list says what a module does before it is installed", () => {
  const context = contextFor(repo, mine());
  assert.ok(list(context).includes("meter  Title [side, status, popup]"));
  assert.ok(list(context, "meter").includes("network: nothing"));
});

test("the command line prints why it refuses", async () => {
  const out = [], err = [];
  const write = { out: (line) => out.push(line), err: (line) => err.push(line) };
  assert.equal(await main(["add", "nope", "--home", mine()], write), 1);
  assert.match(err[0], /there is no module/);
  assert.equal(await main(["what"], write), 1);
  assert.equal(await main(["--bogus"], write), 1);
});
