import { test } from "node:test";
import assert from "node:assert/strict";
import { clean, liveTitle, tagOf } from "../../mods/pokemon-agents/tag.js";

const PROGRAM = { key: "codex", name: "Codex", agent: true };
const agent = (over = {}) => ({
  address: "t1", tab: "tab1", space_name: "web", tab_name: "1",
  title: "✳ Fix the login form", pane_name: null, program: PROGRAM, ...over,
});
const tabs = (tab = {}) => ({ tab1: { id: "tab1", name: "1", named: false, ...tab } });

test("a tab Herdr named after the program shows the agent's live title", () => {
  assert.equal(tagOf(agent(), tabs({ name: "Codex", named: true })), "Fix the login form");
});

test("an unnamed tab shows the agent's live title", () => {
  assert.equal(tagOf(agent(), tabs()), "Fix the login form");
});

test("a name the person gave the tab wins over the live title", () => {
  assert.equal(tagOf(agent(), tabs({ name: "Shorts", named: true })), "Shorts");
});

test("a pane name wins over everything", () => {
  assert.equal(tagOf(agent({ pane_name: "reviewer" }), tabs({ name: "Shorts", named: true })), "reviewer");
});

test("with nothing telling in the title, the space name is used", () => {
  for (const title of ["Codex", "codex", "~/Dev/web", "/home/me/web", "me@host", "t1", ""]) {
    assert.equal(tagOf(agent({ title }), tabs({ name: "Codex", named: true })), "web", title);
  }
});

test("without a space name, the tab name and then the address are used", () => {
  assert.equal(tagOf(agent({ title: "", space_name: "" }), tabs()), "1");
  assert.equal(tagOf(agent({ title: "", space_name: "", tab_name: "" }), {}), "t1");
});

test("status glyphs are dropped, a leading bracket is kept", () => {
  assert.equal(clean("⠋ Thinking"), "Thinking");
  assert.equal(clean("[ ! ] Deploy"), "Deploy");
  assert.equal(clean("[web] login"), "[web] login");
  assert.equal(liveTitle(agent({ title: "π 🔍 Search docs" })), "π 🔍 Search docs");
});

test("a support or fix label on the terminal wins over every name and title", () => {
  const named = tabs({ name: "Shorts", named: true });
  assert.equal(tagOf(agent({ pane_name: "mine" }), named, { t1: { support: "1234" } }), "1234");
  assert.equal(tagOf(agent(), named, { t1: { fix: "login-bug" } }), "login-bug");
  assert.equal(tagOf(agent(), named, { t1: { support: "1234", fix: "x" } }), "1234");
});

test("labels on another terminal, or other labels, change nothing", () => {
  assert.equal(tagOf(agent(), tabs(), { t9: { support: "1234" } }), "Fix the login form");
  assert.equal(tagOf(agent(), tabs(), { t1: { where: "web / 1" } }), "Fix the login form");
});
