import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPrompt, applyShell, applyTodo, applyTool, applyUpdate, emptyMission, oneLine } from "../../mods/mission-control/reader/mission.mjs";

const phases = (...tasks) => [{ name: "Tasks", tasks: tasks.map(([content, status]) => ({ content, status })) }];

describe("goal and needs", () => {
  it("keeps the first request only, apart from the goal", () => {
    const first = applyPrompt(emptyMission(), "  Fix the\nlogin bug ");
    assert.equal(first.request, "Fix the login bug");
    assert.equal(first.goal, undefined);
    assert.equal(applyPrompt(first, "and hurry").request, "Fix the login bug");
  });

  it("never replaces the goal with an empty one", () => {
    const mission = applyUpdate(emptyMission(), { goal: "Ship" }, 1);
    assert.equal(applyUpdate(mission, { goal: "  " }, 2).goal, "Ship");
  });

  it("cuts to one line without splitting a character", () => {
    assert.equal(oneLine("a\u0007\u2028b", 10), "a b");
    assert.equal(oneLine("🚀🚀🚀🚀", 3), "🚀🚀…");
  });

  it("replaces the list of needs, keeping when each was first asked", () => {
    const before = applyUpdate(emptyMission(), { needs_you: ["merge !2", "a token"] }, 10);
    const after = applyUpdate(before, { needs_you: ["a token", "a token", "pick a name"] }, 20);
    assert.deepEqual(after.needsYou, [{ text: "a token", since: 10 }, { text: "pick a name", since: 20 }]);
    assert.equal(applyUpdate(after, { goal: "x" }, 30).needsYou.length, 2);
    assert.deepEqual(applyUpdate(after, { needs_you: [] }, 30).needsYou, []);
  });
});

describe("tasks", () => {
  it("stamps start and finish once, and no start that was never seen", () => {
    let mission = applyTodo(emptyMission(), phases(["a", "in_progress"], ["b", "pending"]), 100);
    mission = applyTodo(mission, phases(["a", "completed"], ["b", "completed"]), 200);
    mission = applyTodo(mission, phases(["a", "completed"], ["b", "completed"]), 300);
    assert.deepEqual(mission.tasks, [
      { phase: "Tasks", text: "a", status: "completed", startedAt: 100, finishedAt: 200 },
      { phase: "Tasks", text: "b", status: "completed", finishedAt: 200 },
    ]);
  });

  it("starts from zero when a new list repeats a finished task", () => {
    let mission = applyTodo(emptyMission(), phases(["Run tests", "completed"]), 200);
    mission = applyTodo(mission, phases(["Run tests", "pending"]), 900);
    assert.deepEqual(mission.tasks[0], { phase: "Tasks", text: "Run tests", status: "pending" });
  });

  it("ignores a failed or read-only call of pi's tools", () => {
    const tool = (details, isError) => applyTool(emptyMission(), { toolName: "todo", details, isError }, 1).tasks.length;
    assert.equal(tool({ op: "init", phases: phases(["a", "pending"]) }, true), 0);
    assert.equal(tool({ op: "view", phases: phases(["a", "pending"]) }, false), 0);
    assert.equal(tool({ op: "init", phases: phases(["a", "pending"]) }, false), 1);
  });
});

describe("pull requests", () => {
  const labels = (command, output) => applyShell(emptyMission(), command, output, 1).prs.map((pr) => pr.label);
  const gh = "https://github.com/acme/app/pull/12";

  for (const [name, command, output, expected] of [
    ["GitHub", "git push && gh pr create --fill", `Creating pull request\n${gh}\n`, ["app#12"]],
    ["GitLab subgroup", "glab mr create --fill", "https://gitlab.example.com/acme/team/app/-/merge_requests/7", ["app!7"]],
    ["only listing", "gh pr list", gh, []],
    ["no link printed", "gh pr create --web", "Opening in your browser", []],
    ["a link that is not https", "gh pr create", "http://github.com/acme/app/pull/12", []],
  ]) {
    it(name, () => assert.deepEqual(labels(command, output), expected));
  }

  it("records every one a command opens, and no link from what follows", () => {
    const [api, web, other] = [1, 2, 3].map((n) => `https://github.com/acme/app/pull/${n}`);
    assert.deepEqual(labels("(cd api && gh pr create); (cd web && gh pr create)", `${api}\n${web}`), ["app#1", "app#2"]);
    assert.deepEqual(labels("gh pr create --fill && gh pr view 3", `${api}\n${other}`), ["app#1"]);
    assert.deepEqual(labels("gh pr list; gh pr create --fill", `${other}\n${api}`), ["app#1"]);
  });

  it("lists the same one once", () => {
    const once = applyShell(emptyMission(), "gh pr create", gh, 1);
    assert.equal(applyShell(once, "gh pr create", `already exists: ${gh}`, 2), once);
  });
});
