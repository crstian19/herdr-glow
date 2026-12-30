import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import * as kit from "./_kit.mjs";
import { answer, rules } from "../../mods/mission-control/agent/hook.mjs";
import { mergeList, parseList, writeMarkdown } from "../../mods/mission-control/agent/list.mjs";
import { listFile, LIST_VERSION, readList, toldList } from "../../mods/mission-control/reader/list.mjs";
import { cleanLink, applyUpdate, emptyMission } from "../../mods/mission-control/reader/mission.mjs";
import { isWebLink, parseMission, sections, STATE_VERSION, summaryLine } from "../../mods/mission-control/view.js";

const MIN = 60_000;
const PROGRAM = new URL("../../mods/mission-control/agent/mission.mjs", import.meta.url).pathname;
const URL_17 = "https://github.com/acme/shop/pull/17";
const LIST = `# Sell the $4 plan in India

## Needs you
- **Send the launch email** To 103 free users. Read the test email, then press send. [Mailer ↗](https://mail.example.com/c/9)

## In progress
- **Price page** Shows the plan to visitors from India only,
  and waits for the deploy.

## Not started
- **Refund rules**

## Done
- **[shop#17](${URL_17})** The checkout takes the new plan.
`;
const lineOf = (section, line) => `# Goal\n## ${section}\n${line}`;
const errorOf = (markdown) => parseList(markdown).errors.join("\n");
const save = (previous, markdown, now) => mergeList(previous, parseList(markdown), now);

describe("reading what an agent wrote", () => {
  it("takes each section, its links and wrapped lines", () => {
    const { title, items, errors } = parseList(LIST);
    assert.deepEqual(errors, []);
    assert.equal(title, "Sell the $4 plan in India");
    assert.deepEqual(items, [
      { section: "needs", title: "Send the launch email", text: "To 103 free users. Read the test email, then press send. Mailer ↗", url: "https://mail.example.com/c/9" },
      { section: "doing", title: "Price page", text: "Shows the plan to visitors from India only, and waits for the deploy." },
      { section: "next", title: "Refund rules", text: "" },
      { section: "done", title: "shop#17", text: "The checkout takes the new plan.", url: URL_17 },
    ]);
  });

  for (const [name, line, title, text, url] of [
    ["a link without bold", `- [shop#17](${URL_17}) New plan.`, "shop#17", "New plan.", URL_17],
    ["a colon after the name", "- **Price page:** Live.", "Price page", "Live.", undefined],
    ["a dash after the name", "* **Price page** — Live.", "Price page", "Live.", undefined],
    ["a bare link to a site", "- **Checkout** Live on https://shop.example.com/in", "Checkout", "Live on shop.example.com", "https://shop.example.com/in"],
    ["a site without a path", "- **Checkout** Live on [the shop](https://shop.example.com)", "Checkout", "Live on the shop", "https://shop.example.com/"],
    ["an address that can't exist as text", "- **Checkout** Live on https://a.b:99999/x", "Checkout", "Live on https://a.b:99999/x", undefined],
    ["a bare link", `- **Checkout** Live, see ${URL_17}.`, "Checkout", "Live, see shop#17.", URL_17],
  ]) {
    it(`takes ${name}`, () => assert.deepEqual(parseList(lineOf("Done", line)).items, [{ section: "done", title, text, ...(url ? { url } : {}) }]));
  }

  it("does not take a wrapped reference for a heading", () => {
    const { title, items } = parseList("# Goal\n## Done\n- **A** it was fixed in\n  #17 and deployed.");
    assert.deepEqual([title, items[0].text], ["Goal", "it was fixed in #17 and deployed."]);
  });

  it("takes the Spanish headings", () => {
    assert.deepEqual(parseList("# Meta\n## Te necesita\n- **A** x\n## En curso\n- **B** x\n## Sin empezar\n- **C** x\n## Hecho\n- **D** x").items.map((item) => item.section), ["needs", "doing", "next", "done"]);
  });

  for (const [name, markdown, expected] of [
    ["no title", "## Done\n- **A** b", /first line must be "# "/],
    ["an empty text", "", /first line must be "# "/],
    ["an unknown section", lineOf("Maybe", "- **A** b"), /Unknown section "Maybe"/],
    ["an item without a name", lineOf("Done", "- fixed it"), /Start the item with a bold name/],
    ["a pull request that explains nothing", lineOf("Done", `- **[shop#17](${URL_17})**`), /says nothing after its name/],
    ["a need that explains nothing", lineOf("Needs you", "- **Merge**"), /says nothing after its name/],
    ["a long text", lineOf("Done", `- **A** ${"b".repeat(241)}`), /more than 240/],
    ["a long name", lineOf("Done", `- **${"a".repeat(81)}** b`), /over 80/],
    ["a repeated item", lineOf("Done", "- **A** b\n- **a** c"), /is there twice/],
    ["six needs", lineOf("Needs you", [1, 2, 3, 4, 5, 6].map((n) => `- **N${n}** x`).join("\n")), /At most 5/],
    ["text outside a section", "# Goal\n- **A** b", /under a "## " section/],
  ]) {
    it(`refuses ${name}`, () => assert.match(errorOf(markdown), expected));
  }

  it("never throws, whatever it is given", () => {
    const bits = ["# ", "## Done", "- ", "**", "[a](", "https://a.b/c", "https://", "https://[", "https://1.2.3.4.5", "https://a.b:99999/x", "\\", "]", ")", "\n", "x", "`", "<", "🚀", "\u0000", "## "];
    for (let i = 0; i < 3000; i++) {
      const markdown = Array.from({ length: 12 }, (_, k) => bits[(i * (2 * k + 3) + k * k) % bits.length]).join("");
      assert.doesNotThrow(() => mergeList(undefined, parseList(markdown), 1));
    }
  });
});

describe("putting the times", () => {
  const doing = "# G\n## In progress\n- **Price page** Building.";
  const done = "# G\n## Done\n- **Price page** Live in India.";

  it("says when each thing started and ended", () => {
    const first = save(undefined, doing, 10 * MIN).list;
    const again = save(first, doing.replace("Building", "Waiting"), 20 * MIN).list;
    assert.deepEqual([again.items[0].at, again.items[0].startedAt, again.items[0].text], [10 * MIN, 10 * MIN, "Waiting."]);
    const { list, dropped } = save(again, done, 40 * MIN);
    assert.deepEqual(list.items, [{ section: "done", title: "Price page", text: "Live in India.", at: 40 * MIN, startedAt: 10 * MIN }]);
    assert.deepEqual(dropped, []);
  });

  it("keeps the start while something waits for the person", () => {
    const first = save(undefined, doing, 10 * MIN).list;
    const waiting = save(first, "# G\n## Needs you\n- **Price page** Say yes.", 20 * MIN).list;
    assert.deepEqual([waiting.items[0].at, waiting.items[0].startedAt], [20 * MIN, 10 * MIN]);
    assert.equal(save(waiting, done, 30 * MIN).list.items[0].startedAt, 10 * MIN);
  });

  it("starts from zero when something done is open again", () => {
    const first = save(save(undefined, doing, 1).list, done, 2).list;
    assert.equal(save(first, doing, 9 * MIN).list.items[0].startedAt, 9 * MIN);
  });

  it("keeps what was done before, newest first, and up to thirty", () => {
    let list;
    for (let i = 1; i <= 33; i++) list = save(list, `# G\n## Done\n- **Step ${i}** x`, i * MIN).list;
    assert.equal(list.items.length, 30);
    assert.equal(list.items[0].title, "Step 33");
  });

  it("follows an item that changed its name by its link", () => {
    const first = save(undefined, `# G\n## In progress\n- **[shop#17](${URL_17})** Open.`, MIN).list;
    const { list, dropped } = save(first, `# G\n## Done\n- **Checkout** Merged. ${URL_17}`, 5 * MIN);
    assert.deepEqual([list.items.length, list.items[0].startedAt, dropped], [1, MIN, []]);
  });

  it("keeps what is done when its link has something new to do", () => {
    const first = save(undefined, `# G\n## Done\n- **[shop#17](${URL_17})** Opened.`, MIN).list;
    const { list } = save(first, `# G\n## Needs you\n- **Merge it** Ready. ${URL_17}`, 5 * MIN);
    assert.deepEqual(list.items.map((item) => [item.section, item.title]), [["needs", "Merge it"], ["done", "shop#17"]]);
  });

  it("does not mix two items with one link", () => {
    const first = save(undefined, `# G\n## Done\n- **Review** Read. ${URL_17}`, MIN).list;
    const { list } = save(first, `# G\n## Done\n- **Merge** In. ${URL_17}\n- **Deploy** Live. ${URL_17}`, 5 * MIN);
    assert.deepEqual(list.items.map((item) => item.title).sort(), ["Deploy", "Merge", "Review"]);
  });

  it("names the open items that vanished", () => {
    assert.deepEqual(save(save(undefined, LIST, 1).list, "# G", 2).dropped, ["Send the launch email", "Price page", "Refund rules"]);
  });

  it("writes a list that reads back the same", () => {
    const { list } = save(undefined, LIST, 1);
    const again = save(list, writeMarkdown(list), 2 * MIN).list;
    assert.deepEqual(again.items, list.items);
  });

  for (const name of ["Fix [bug] here", "Odd ] name", "Back\\slash \\] end", "[x]"]) {
    it(`reads back the name ${name} with a link`, () => {
      const list = { version: 1, title: "G", updatedAt: 1, items: [{ section: "done", title: name, text: "ok", url: URL_17, at: 1 }] };
      assert.deepEqual(parseList(writeMarkdown(list)).items, [{ section: "done", title: name, text: "ok", url: URL_17 }]);
    });
  }
});

describe("the hook of Claude Code", () => {
  const list = save(undefined, LIST, 5).list;
  const tool = (command, extra) => ({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command }, ...extra });
  const given = { list, command: "node m.mjs", memory: { writtenAt: 5, calls: 0, forge: false } };

  it("starts with the rules, and with the list when there is one", () => {
    assert.equal(answer({ hook_event_name: "SessionStart" }, { command: "node m.mjs" }).say, rules("node m.mjs"));
    assert.match(answer({ hook_event_name: "SessionStart" }, given).say, /- \*\*\[Send the launch email\]/);
  });

  it("the example in the rules is a list it accepts", () => {
    const example = /<<'LIST'\n([\s\S]*?)\nLIST/.exec(rules("x"))[1].replaceAll("https://…", "https://a.b/c");
    assert.equal(errorOf(example), "");
  });

  it("repeats what waits on the person when they write", () => {
    assert.match(answer({ hook_event_name: "UserPromptSubmit" }, given).say, /- Send the launch email/);
    assert.equal(answer({ hook_event_name: "UserPromptSubmit" }, { command: "x" }).say, "");
  });

  for (const command of ["gh pr create --fill", "cd a && gh pr merge 3 --squash", "glab mr create", "glab api -X PUT projects/:id/merge_requests/2/merge"]) {
    it(`asks for the list once after ${command}`, () => {
      const first = answer(tool(command), given);
      assert.match(first.say, /pull request changed/);
      assert.equal(answer(tool(command), { ...given, memory: first.memory }).say, "");
      const newer = { ...list, updatedAt: 6 };
      const beside = answer(tool(`${command} && node m.mjs <<'LIST'`), { ...given, memory: first.memory, list: newer });
      assert.equal(beside.say, "");
      assert.match(answer(tool(command), { ...given, memory: beside.memory, list: newer }).say, /pull request changed/);
    });
  }

  const asks = (start, times) => {
    const at = [];
    let { memory } = start;
    for (let i = 1; i <= times; i++) {
      const next = answer(tool("ls"), { ...start, memory });
      if (next.say) at.push(i);
      memory = next.memory;
    }
    return at;
  };
  it("reminds after ten steps without a list, and then every so often", () => assert.deepEqual(asks({ command: "x" }, 70), [10, 40, 70]));
  it("reminds every thirty steps with one", () => assert.deepEqual(asks(given, 70), [30, 60]));

  it("leaves sub-agents and other events alone", () => {
    assert.equal(answer(tool("gh pr create", { agent_id: "a1" }), given).say, "");
    assert.equal(answer({ hook_event_name: "Stop" }, given).say, "");
  });
});

describe("the command", { skip: process.platform === "win32" }, () => {
  const setup = (info) => {
    const home = kit.tempHome();
    const session = "aaaa1111-0000";
    kit.write(join(home, "bin/hc"), `#!/bin/sh\ncat <<'END'\n${JSON.stringify(info ?? { ...kit.hcInfo("claude", { pid: process.pid }), labels: { "focus-resume.agent": "claude", "focus-resume.session": session } })}\nEND\n`);
    chmodSync(join(home, "bin/hc"), 0o755);
    const env = { HOME: home, PATH: `${join(home, "bin")}:${process.env.PATH}`, HC_TERMINAL_ID: "t7", CLAUDE_CODE_SESSION_ID: session, CLAUDE_CODE_ENTRYPOINT: "cli" };
    const call = (args, input, extra) => spawnSync(process.execPath, [PROGRAM, ...args], { env: { ...env, ...extra }, input, encoding: "utf8" });
    return { home, session, env, call, file: listFile(home, { agent: "claude", session }, "t7") };
  };

  it("saves a list only the user can read, and the panel gets it", () => {
    const { home, call, file, env } = setup();
    kit.claudeFile(home, "aaaa1111-0000", kit.CLAUDE);
    assert.equal(call([], LIST).stdout, "Saved.\n");
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.match(call(["show"]).stdout, /# Sell the \$4 plan in India/);
    const reader = new URL("../../mods/mission-control/reader/main.mjs", import.meta.url).pathname;
    const mission = parseMission(execFileSync(process.execPath, [reader, "t7"], { env, encoding: "utf8" }));
    assert.equal(mission.goal, "Sell the $4 plan in India");
    assert.equal(mission.needs.at(-1).detail, "To 103 free users. Read the test email, then press send. Mailer ↗");
  });

  it("shows the list of an agent whose session it can't find", () => {
    const { call, env } = setup();
    call([], LIST);
    const reader = new URL("../../mods/mission-control/reader/main.mjs", import.meta.url).pathname;
    assert.equal(parseMission(execFileSync(process.execPath, [reader, "t7"], { env, encoding: "utf8" })).goal, "Sell the $4 plan in India");
  });

  it("says what is wrong and saves nothing", () => {
    const { call, file } = setup();
    const { status, stdout } = call([], "# G\n## Done\n- **A**");
    assert.equal(status, 1);
    assert.match(stdout, /Not saved:\n- "A" says nothing after its name/);
    assert.equal(existsSync(file), false);
  });

  it("does not let a headless run write over the session of its parent", () => {
    const { call, file } = setup();
    call([], LIST);
    const { status, stdout } = call([], "# Other", { CLAUDE_CODE_SESSION_ID: "bbbb2222-0000" });
    assert.deepEqual([status, /another session/.test(stdout)], [0, true]);
    assert.equal(readList(file).title, "Sell the $4 plan in India");
    assert.equal(call(["hook"], JSON.stringify({ hook_event_name: "SessionStart", session_id: "x-123456" }), { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }).stdout, "");
  });

  it("stays out of the way outside herdr", () => {
    const { call, home } = setup();
    const outside = { HC_TERMINAL_ID: "" };
    assert.match(call([], LIST, outside).stdout, /no panel/);
    assert.equal(call(["hook"], JSON.stringify({ hook_event_name: "SessionStart", session_id: "aaaa1111-0000" }), outside).stdout, "");
    assert.deepEqual(readdirSync(home), ["bin"]);
  });

  it("answers a hook with context, and nothing for one it can't read", () => {
    const { call, session } = setup();
    const out = JSON.parse(call(["hook"], JSON.stringify({ hook_event_name: "SessionStart", session_id: session })).stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
    assert.ok(out.hookSpecificOutput.additionalContext.includes(PROGRAM));
    for (const input of ["", "{", "[]", JSON.stringify({ hook_event_name: "SessionStart", session_id: "../../x" })]) {
      const { status, stdout } = call(["hook"], input);
      assert.deepEqual([status, stdout], [0, ""]);
    }
  });

  it("does not show a terminal's old list to a new agent without a session", () => {
    const place = { agent: "agy" };
    const { home, call } = setup(kit.hcInfo("agy", { pid: process.pid }));
    kit.write(listFile(home, place, "t7"), JSON.stringify({ version: LIST_VERSION, title: "Old", updatedAt: 5, items: [] }));
    assert.equal(call(["show"]).stdout, "No list yet.\n");
  });
});

describe("the list in the panel", () => {
  const now = 100 * MIN;
  const written = (markdown, at = now) => save(save(undefined, "# G\n## In progress\n- **shop#17** Open.", at - 65 * MIN).list, markdown, at).list;
  const mission = (fields) => parseMission(JSON.stringify({ version: STATE_VERSION, status: "idle", updatedAt: 1, title: "Old title", needsYou: [], tasks: [], prs: [], ...fields }));
  const rowsOf = (shown, title) => sections(shown, now).find((section) => section.title === title)?.rows;

  it("puts its words above what the session tells", () => {
    const shown = mission({
      list: written(LIST),
      recap: "Did things",
      tasks: [{ text: "edit file", status: "completed", finishedAt: 9 }, { text: "open", status: "pending" }],
      helpers: [{ text: "Look around", startedAt: 1, finishedAt: 2 }, { text: "Reviewing", startedAt: 1 }],
      prs: [{ url: URL_17, label: "shop#17", openedAt: 1 }, { url: "https://github.com/acme/shop/pull/18", label: "shop#18", openedAt: 2 }],
    });
    assert.deepEqual([shown.goal, shown.recap, shown.updatedAt], ["Sell the $4 plan in India", "", now]);
    assert.deepEqual(rowsOf(shown, "Needs you").map(({ text, detail, url }) => [text, Boolean(detail), url]), [["Send the launch email", true, "https://mail.example.com/c/9"]]);
    assert.deepEqual(rowsOf(shown, "In progress").map((row) => row.text), ["Price page", "Reviewing"]);
    assert.deepEqual(rowsOf(shown, "Not started").map((row) => row.text), ["Refund rules"]);
    const [done, ...others] = rowsOf(shown, "Done");
    assert.deepEqual([done.text, done.detail, done.url, others], ["shop#17", "The checkout takes the new plan.", URL_17, []]);
    assert.match(done.note, /^\d\d:\d\d · 1h 05m$/);
    assert.deepEqual(rowsOf(shown, "Pull requests").map((row) => row.text), ["shop#18"]);
    assert.equal(summaryLine(shown).at(-1).text, "#18");
  });

  it("still names a pull request in one line once the list explains it", () => {
    const shown = mission({ list: written(LIST), prs: [{ url: URL_17, label: "shop#17", openedAt: 1 }] });
    assert.equal(rowsOf(shown, "Pull requests"), undefined);
    assert.equal(summaryLine(shown).at(-1).text, "#17");
  });

  it("leaves the tasks where the list says nothing", () => {
    const shown = mission({ list: written("# G\n## Needs you\n- **A** b"), tasks: [{ text: "open", status: "pending" }, { text: "over", status: "completed", finishedAt: 3 }] });
    assert.deepEqual(rowsOf(shown, "Not started").map((row) => row.text), ["open"]);
    assert.deepEqual(rowsOf(shown, "Done").map((row) => row.text), ["over"]);
  });

  it("keeps the last request short next to a list, and whole without one", () => {
    const latest = { text: "🚀".repeat(150), at: 1 };
    assert.equal([...mission({ latest, list: written(LIST) }).latest.text].length, 100);
    assert.equal(mission({ latest }).latest.text, latest.text);
  });

  it("still puts an open question first", () => {
    const shown = mission({ status: "asking", question: "Which name?", list: written(LIST) });
    assert.deepEqual(rowsOf(shown, "Needs you").map((row) => row.text), ["Which name?", "Send the launch email"]);
  });

  it("opens web links only", () => {
    const list = { version: 1, title: "G", updatedAt: 1, items: [{ section: "done", title: "A", text: "b", at: 1, url: "file:///etc/passwd" }] };
    assert.equal(rowsOf(mission({ list }), "Done")[0].url, undefined);
  });

  it("never throws, whatever the list holds", () => {
    for (const list of [1, [], "x", { title: 4 }, { title: "a" }, { title: "a", items: [null, 1, {}, { title: "b", section: "done" }] }]) {
      assert.doesNotThrow(() => sections(mission({ list }), now));
    }
  });
});

describe("what pi told its tool", () => {
  it("becomes a list, with the lines of older sessions too", () => {
    const told = applyUpdate(applyUpdate(emptyMission(), { goal: "Ship", needs_you: ["Say yes", { title: "Merge app#3", text: "Ready", url: URL_17 }], done: [{ title: "Login", text: "Works" }] }, 5), { done: [{ title: "Deploy", text: "Live" }] }, 9);
    assert.deepEqual(toldList(told, undefined, 9), {
      version: LIST_VERSION,
      title: "Ship",
      updatedAt: 9,
      items: [
        { section: "needs", title: "Say yes", text: "", at: 5 },
        { section: "needs", title: "Merge app#3", text: "Ready", url: URL_17, at: 5 },
        { section: "done", title: "Deploy", text: "Live", at: 9 },
        { section: "done", title: "Login", text: "Works", at: 5 },
      ],
    });
    assert.equal(toldList(emptyMission(), "Title", 9), undefined);
  });

  it("never throws, whatever the tool was given", () => {
    for (const value of [null, 1, "x", [], [null], [1], [{}], [{ title: 4, url: 5 }]]) {
      assert.doesNotThrow(() => toldList(applyUpdate(emptyMission(), { goal: value, needs_you: value, done: value }, 1), "t", 1));
    }
  });
});

describe("links", () => {
  for (const [link, clean] of [
    ["https://a.b/c:d@e,f?q=1#x", "https://a.b/c%3Ad%40e%2Cf?q=1#x"],
    ["https://me:secret@a.b/c", "https://a.b/c"],
    ["https://a.b/`x`$(y)", "https://a.b/%60x%60%24%28y%29"],
    ["http://a.b/c", undefined],
    ["javascript:alert(1)", undefined],
    [undefined, undefined],
  ]) {
    it(`reads ${link}`, () => {
      assert.equal(cleanLink(link), clean);
      if (clean) assert.ok(isWebLink(clean));
    });
  }
});
