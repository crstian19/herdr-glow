import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STATE_VERSION as WRITTEN } from "../../mods/mission-control/reader/mission.mjs";
import { missionDir, missionFile } from "../../mods/mission-control/reader/store.mjs";
import { clock, duration, findBlock, isWebLink, keyAction, locate, onScreen, parseMission, sections, shortcut, STATE_VERSION, summaryLine, took } from "../../mods/mission-control/view.js";

const MIN = 60_000;
const state = (fields) => JSON.stringify({ version: STATE_VERSION, status: "idle", updatedAt: 1, needsYou: [], tasks: [], prs: [], ...fields });
const texts = (items) => items.map((item) => item.text);

describe("panel state", () => {
  it("agrees with the reader and the extension on version and place", () => {
    assert.equal(STATE_VERSION, WRITTEN);
    assert.equal(`/home/me/${locate("t7").path}`, missionFile("t7", missionDir("/home/me")));
  });

  it("splits tasks by state, newest finished first", () => {
    const mission = parseMission(state({
      goal: "Ship",
      tasks: [
        { text: "a", status: "completed", startedAt: 0, finishedAt: 5 * MIN },
        { text: "b", status: "completed", finishedAt: 9 * MIN },
        { text: "c", status: "in_progress", startedAt: 9 * MIN },
        { text: "d", status: "pending" },
        { text: "e", status: "abandoned" },
      ],
    }));
    assert.deepEqual(mission.done.map((task) => [task.text, took(task)]), [["b", null], ["a", "5m"]]);
    assert.deepEqual(texts(mission.doing), ["c"]);
    assert.deepEqual(texts(mission.next), ["d"]);
    assert.deepEqual(mission.progress, { closed: 3, total: 5 });
  });

  it("puts sub-agents with the tasks but outside the progress bar", () => {
    const mission = parseMission(state({
      tasks: [{ text: "task", status: "completed", finishedAt: 5 }],
      helpers: [{ text: "running", startedAt: 1 }, { text: "over", startedAt: 1, finishedAt: 9 }],
    }));
    assert.deepEqual(texts(mission.doing), ["running"]);
    assert.deepEqual(texts(mission.done), ["over", "task"]);
    assert.deepEqual(mission.progress, { closed: 1, total: 1 });
    assert.deepEqual(sections(mission, 10).map((section) => section.rows.map((row) => row.mark)), [["◇"], ["◇", "✓"]]);
  });

  it("shows ten finished tasks and counts the rest", () => {
    const tasks = Array.from({ length: 13 }, (_, i) => ({ text: `t${i}`, status: "completed", finishedAt: i }));
    const mission = parseMission(state({ tasks }));
    assert.equal(mission.done.length, 10);
    assert.equal(mission.doneHidden, 3);
  });

  it("shows eight pull requests, newest first, and counts the rest", () => {
    const prs = Array.from({ length: 11 }, (_, i) => ({ url: `https://github.com/a/b/pull/${i}`, label: `b#${i}`, openedAt: i }));
    const mission = parseMission(state({ prs }));
    assert.deepEqual(mission.prs.map((pr) => pr.label), [10, 9, 8, 7, 6, 5, 4, 3].map((n) => `b#${n}`));
    assert.equal(sections(mission, 20)[0].rows.at(-1).text, "and 3 more");
  });

  it("puts an open question above the other needs", () => {
    const mission = parseMission(state({ status: "asking", question: "Which name?", questionAt: 5, needsYou: [{ text: "merge", since: 1 }] }));
    assert.deepEqual(mission.needs, [{ text: "Which name?", since: 5 }, { text: "merge", since: 1 }]);
    assert.deepEqual(parseMission(state({ status: "working", question: "Old" })).needs, []);
  });

  it("prefers the goal, then the title, then the request, and repeats none of them below", () => {
    const request = "please fix the login, it broke yesterday";
    assert.equal(parseMission(state({ goal: "Fix login", title: "Login fix", request })).goal, "Fix login");
    assert.equal(parseMission(state({ title: "Login fix", request })).goal, "Login fix");
    const bare = parseMission(state({ request, recap: request, latest: { text: request, at: 1 } }));
    assert.deepEqual([bare.goal, bare.recap, bare.latest], [request, "", null]);
  });

  for (const raw of [null, "", "{", "null", "[]", '{"version":99}']) {
    it(`shows nothing for ${JSON.stringify(raw)}`, () => assert.equal(parseMission(raw), null));
  }

  it("never throws, whatever the state holds", () => {
    const values = [null, 1, -1, "x", true, [], [null], [{}], {}, { text: 4, at: "x" }, [{ url: "https://a.b/c/pull/1", label: 7 }]];
    const fields = ["goal", "status", "needsYou", "tasks", "prs", "updatedAt", "question", "title", "helpers", "latest", "recap", "agent"];
    for (let i = 0; i < fields.length * values.length; i++) {
      const fuzzed = Object.fromEntries(fields.map((field, k) => [field, values[(i * (k + 3) + k) % values.length]]));
      assert.doesNotThrow(() => sections(parseMission(JSON.stringify({ ...fuzzed, version: STATE_VERSION })), 1));
    }
  });
});

describe("one line form", () => {
  it("says what needs you, the progress and the newest PR", () => {
    const mission = parseMission(state({
      needsYou: [{ text: "a" }, { text: "b" }],
      tasks: [{ text: "t", status: "completed" }, { text: "u", status: "pending" }],
      prs: [{ url: "https://github.com/a/b/pull/3", label: "b#3" }, { url: "https://github.com/a/b/pull/17", label: "b#17" }],
    }));
    assert.deepEqual(texts(summaryLine(mission)), ["2 need you", "1/2", "#17"]);
  });

  it("says nothing when there is nothing", () => {
    assert.deepEqual(summaryLine(parseMission(state({ goal: "x" }))), []);
    assert.deepEqual(summaryLine(null), []);
  });
});

describe("panel helpers", () => {
  const panes = { children: [{ content: { tab: "active" } }] };
  const block = { children: [{ children: [{ content: { agent: "focused" } }] }] };
  for (const [name, focus, layout, expected] of [
    ["the focused pane", { terminal: "t7", agent: "t9" }, panes, "t7"],
    ["the agent block", { terminal: "t7", agent: "t9" }, block, "t9"],
    ["what replaced the pane", { terminal: "t7", shown: "t8", agent: "t9" }, block, "t8"],
    ["the pane when the block is empty", { terminal: "t7", agent: null }, block, "t7"],
    ["nothing", null, panes, null],
  ]) {
    it(`follows ${name}`, () => assert.equal(onScreen(focus, layout), expected));
  }

  it("locates a terminal here or elsewhere, and nothing that is not one", () => {
    assert.equal(locate("t7").machine, null);
    assert.deepEqual([locate("box/t1b").machine, locate("box/t1b").id], ["box", "t1b"]);
    assert.equal(locate("box/../t1;rm"), null);
    assert.equal(locate(null), null);
  });

  it("finds a block by what it shows, whatever its id", () => {
    const layout = { id: "root", children: [{ id: "s1", content: { mod: "mission-control", props: { part: "status" } } }, { id: "x9", content: { mod: "mission-control" } }] };
    assert.equal(findBlock(layout, "mission-control", (part) => part !== "status"), "x9");
    assert.equal(findBlock(layout, "mission-control", (part) => part === "status"), "s1");
    assert.equal(findBlock(layout, "files", () => true), null);
  });

  for (const [url, expected] of [
    ["https://github.com/acme/app/pull/1", true],
    ["https://git.example.com:8443/a/b/-/merge_requests/2", true],
    ["http://github.com/a", false],
    ["file:///etc/passwd", false],
    ["--help", false],
    ["https://a.com/x\n--flag", false],
    ["https://user@evil.com/", false],
    [undefined, false],
  ]) {
    it(`web link ${JSON.stringify(url)} is ${expected}`, () => assert.equal(isWebLink(url), expected));
  }

  it("writes durations and times", () => {
    assert.deepEqual([-5, 42 * MIN, 65 * MIN, 51 * 60 * MIN].map(duration), ["<1m", "42m", "1h 05m", "2d 3h"]);
    const at = new Date(2026, 11, 28, 9, 5).getTime();
    assert.equal(clock(at, at + MIN), "09:05");
    assert.equal(clock(at, at + 48 * 60 * MIN), "28 Dec 09:05");
  });
});

describe("panel keys", () => {
  const panel = { at: 1, links: ["https://mail.x/c/9", "https://x/a/pull/1", "https://x/a/pull/1", "https://x/b/-/merge_requests/2", null] };
  for (const [key, action] of [
    ["down", { type: "select", to: 2 }],
    ["k", { type: "select", to: 0 }],
    ["escape", { type: "leave" }],
    ["h", { type: "leave" }],
    ["q", { type: "hide" }],
    ["enter", { type: "open", url: "https://x/a/pull/1" }],
    ["o", { type: "open", url: "https://x/a/pull/1" }],
    ["2", { type: "open", url: "https://x/b/-/merge_requests/2" }],
    ["3", null],
    ["0", null],
    ["x", null],
    ["constructor", null],
  ]) {
    it(key, () => assert.deepEqual(keyAction(key, panel), action));
  }

  it("opens nothing from a row without a link", () => {
    assert.equal(keyAction("enter", { ...panel, at: 4 }), null);
    assert.equal(keyAction("o", { at: 0, links: [] }), null);
  });

  it("always selects a row that exists", () => {
    for (let count = 0; count < 8; count++) {
      let at = 0;
      for (const key of "jjkjjjjjjjjjkkkkkkkkkkkj") {
        at = keyAction(key, { at, links: Array(count).fill(null) }).to;
        assert.ok(at >= 0 && at <= Math.max(0, count - 1));
      }
    }
  });

  it("names the key bound to an action, or nothing", () => {
    const keys = [{ keys: "ctrl-shift-g", action: "layout.toggle:side" }];
    assert.equal(shortcut(keys, "layout.toggle:side"), "Ctrl+Shift+G");
    assert.equal(shortcut(keys, "app.help"), "");
  });
});
