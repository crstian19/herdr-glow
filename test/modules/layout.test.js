import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyShown, place } from "../../tools/modules/place.mjs";
import { unplace } from "../../tools/modules/unplace.mjs";
import { nodes } from "../../tools/modules/tree.mjs";
import { MODULES, layout } from "./kit.js";

const SHAPES = ["main", "terminals", "herdr-glow", "pixel-hq", "win98"];
const WITHOUT = { terminals: ["agents"], win98: ["agents", "tabs"] };

const jobFor = (name, where) => ({ name, place: where, manifest: MODULES[name], spec: MODULES[name].places[where] });
const install = (json, name, where, containers = []) => place(json, containers, jobFor(name, where));

const cases = Object.entries(MODULES).flatMap(([name, spec]) => Object.keys(spec.places)
  .filter((where) => where !== "popup")
  .flatMap((where) => SHAPES.filter((shape) => !WITHOUT[shape]?.includes(where)).map((shape) => ({ name, where, shape }))));

const shows = (json, name) => JSON.stringify(json).includes(`"${name}"`);
const uniqueIds = (json) => {
  const ids = nodes(json).map((node) => node.id).filter(Boolean);
  return ids.length === new Set(ids).size;
};

test("every module goes into every layout shape, once, and comes out without a trace", async (t) => {
  for (const { name, where, shape } of cases) {
    await t.test(`${name} at ${where} in ${shape}`, () => {
      const before = layout(shape);
      const clean = alreadyShown(before, jobFor(name, where)) ? null : install(before, name, where);
      if (!clean) return;
      assert.ok(shows(clean.layout, name));
      assert.ok(uniqueIds(clean.layout));
      assert.ok(alreadyShown(clean.layout, jobFor(name, where)), "a second add must find it");
      const after = unplace(clean.layout, clean.containers, name, clean.placement);
      assert.deepEqual(after.layout, before);
      assert.deepEqual(after.containers, []);
      assert.deepEqual(before, layout(shape), "the input is not changed");
    });
  }
});

const childIds = (json, id) => nodes(json).find((node) => node.id === id).children.map((child) => child.id);

test("each place lands where the contract says", () => {
  assert.deepEqual(childIds(install(layout("herdr-glow"), "meter", "side").layout, "work-body"), ["main", "meter", "panel"]);
  assert.deepEqual(childIds(install(layout("terminals"), "meter", "side").layout, "meter-row"), ["main", "meter"]);
  assert.deepEqual(childIds(install(layout("herdr-glow"), "lists", "left").layout, "sidebar-lists"), ["spaces", "agents", "lists"]);
  assert.deepEqual(childIds(install(layout("terminals"), "lists", "left").layout, "lists-row"), ["lists", "root"]);
  assert.deepEqual(childIds(install(layout("herdr-glow"), "strip", "bottom").layout, "work"), ["tabs", "work-body", "strip", "status-row"]);
  assert.deepEqual(childIds(install(layout("herdr-glow"), "strip", "top").layout, "work"), ["tabs", "strip", "work-body", "status-row"]);
  assert.deepEqual(childIds(install(layout("herdr-glow"), "meter", "status").layout, "status-row"), ["status", "meter"]);
  assert.deepEqual(childIds(install(layout("pixel-hq"), "meter", "status").layout, "meter-row"), ["status", "meter"]);
  assert.deepEqual(childIds(install(layout("main"), "meter", "status").layout, "work"), ["tabs", "work-body", "work-bottom", "meter-status-row"], "an 8px margin is not a status row");
});

test("a wrapper takes the size of the block it wraps, and the root its look", () => {
  const sized = layout("terminals");
  sized.children[1].size = { weight: 2 };
  const row = install(sized, "meter", "side").layout.children[1];
  assert.deepEqual([row.size, row.children[0].size], [{ weight: 2 }, undefined]);
  const root = install(layout("terminals"), "lists", "left").layout;
  assert.deepEqual([root.theme, root.children[1].theme], ["graphite", undefined]);
});

test("a replaced block says which block it is, and the header and toast are put back", () => {
  const glow = install(layout("main"), "bar", "tabs").layout;
  assert.deepEqual(nodes(glow).find((node) => node.id === "tabs").content, { mod: "bar", props: { block: "tabs" } });
  const bare = install(layout("win98"), "head", "header");
  assert.equal(nodes(bare.layout).find((node) => node.id === "main").content.pane.header.content.mod, "head");
  assert.deepEqual(unplace(bare.layout, [], "head", bare.placement).layout, layout("win98"));
});

test("ids never clash with the ones already there", () => {
  const taken = layout("herdr-glow");
  taken.children[0].id = "meter";
  assert.equal(install(taken, "meter", "side").placement.block, "meter-2");
});

test("a layout with no terminals refuses a place next to them", () => {
  const empty = { id: "root", type: "column", children: [] };
  assert.throws(() => install(empty, "meter", "side"), /no block that shows the terminals/);
  assert.throws(() => install(empty, "bar", "tabs"), /no block that shows the tab bar/);
});

test("a block the person gave another module stays", () => {
  const added = install(layout("main"), "meter", "side");
  nodes(added.layout).find((node) => node.id === "meter").content = { mod: "files" };
  const after = unplace(added.layout, added.containers, "meter", added.placement);
  assert.equal(after.changed, false);
  assert.deepEqual(after.layout, added.layout);
});

test("what the person changed elsewhere stays when a module leaves", () => {
  const added = install(layout("herdr-glow"), "meter", "side");
  added.layout.theme = "paper";
  const expected = layout("herdr-glow");
  expected.theme = "paper";
  assert.deepEqual(unplace(added.layout, added.containers, "meter", added.placement).layout, expected);
});
