import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commandLine, envLines, fillCommand, headlessLine, posixScript, psq, shq, splitArgs } from "../../mods/automations/quote.js";
import { agentStart, safePrompt } from "../../mods/automations/agent.js";

const EVIL = [
  "$(touch pwned)", "`touch pwned`", "'; touch pwned; '", '"; touch pwned; "', "a\ntouch pwned", "\\'; touch pwned #",
  "| touch pwned", "&& touch pwned", "$HOME *", "-n", "--dangerously-skip-permissions", "ünï ‘curly’ \u201Cq\u201D",
];

function inShell(body, { env = {}, folder = "f" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "au-quote-"));
  try {
    const dir = join(root, folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(root, "run.sh"), posixScript(body, env, dir));
    const out = execFileSync("bash", [join(root, "run.sh")], { encoding: "utf8", cwd: root });
    assert.equal(existsSync(join(dir, "pwned")) || existsSync(join(root, "pwned")), false, `injected by: ${body}`);
    return out;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const ARGS = "show() { for a in \"$@\"; do printf '[%s]' \"$a\"; done; }\n";

test("shq and the variables give the value back unchanged", () => {
  for (const value of EVIL) {
    assert.equal(inShell(`printf %s ${shq(value)}`), value);
    assert.equal(inShell('printf %s "$HERDR_AUTO_FILES"', { env: { files: value } }), value);
  }
});

test("a variable name cannot carry shell text", () => {
  assert.equal(envLines({ "a;touch pwned": "1" }, false), "export HERDR_AUTO_A_TOUCH_PWNED='1'");
});

test("the folder of a script can have any name", () => {
  for (const folder of ["-rf", "a $(touch pwned)", "it's"]) inShell(":", { folder });
});

test("a custom command keeps the prompt as 1 argument, however the person quoted it", () => {
  const forms = ["show {prompt}", 'show "{prompt}"', "show '{prompt}'", 'show "Task: {prompt}"', "show 'Task: {prompt}'", 'show "a \\" {prompt}"'];
  for (const value of EVIL) {
    for (const form of forms) {
      const line = fillCommand(form, { prompt_file: "/p", run_dir: "/r" }, false);
      const out = inShell(`${ARGS}prompt=${shq(value)}\n${line}`);
      assert.equal(out.match(/\[/g).length, 1, `${form} -> ${out}`);
      assert.ok(out.includes(value), form);
    }
  }
});

test("the file and run folder placeholders stay literal in any quoting", () => {
  const path = "/tmp/$(touch pwned)/it's `x`";
  for (const form of ["show {run_dir}", 'show "{run_dir}"', "show '{prompt_file}'", 'show "d={run_dir}"']) {
    const out = inShell(`${ARGS}${fillCommand(form, { prompt_file: path, run_dir: path }, false)}`);
    assert.ok(out.includes(path), `${form} -> ${out}`);
  }
});

test("an inserted value is not read again for placeholders", () => {
  assert.equal(fillCommand("x {run_dir}", { run_dir: "/a{prompt}$&" }, false), "x '/a{prompt}$&'");
});

test("PowerShell: quotes around a placeholder do not stop or split it", () => {
  const v = { prompt_file: "C:/it's/p", run_dir: "C:/$(x)" };
  assert.equal(fillCommand('a "{prompt}"', v, true), "a $prompt");
  assert.equal(fillCommand('a "Do: {prompt}"', v, true), 'a "Do: $($prompt)"');
  assert.equal(fillCommand("a {prompt_file}", v, true), "a 'C:/it''s/p'");
  assert.equal(fillCommand('a "d={run_dir}"', v, true), 'a "d=C:/`$(x)"');
  assert.equal(psq("\u2018x"), "'\u2018\u2018x'");
});

test("extra arguments are quoted, never shell text", () => {
  const line = headlessLine({ command: "show", args: "--m $(touch pwned) ';touch pwned'", dir: "/r" }, false);
  assert.equal(inShell(`${ARGS}${line}`), "[--m][$(touch][pwned)][;touch pwned]");
  assert.deepEqual(splitArgs(`a "b c" 'd'`), ["a", "b c", "d"]);
});

test("the built-in command passes the prompt and the run folder as 1 word each", () => {
  const line = headlessLine({ key: "claude", dir: "/a b/$(touch pwned)", args: "" }, false);
  const out = inShell(`${ARGS}claude() { show "$@"; }\nprompt=${shq("$(touch pwned) x")}\n${line}`);
  assert.equal(out, "[-p][$(touch pwned) x][--add-dir][/a b/$(touch pwned)]");
});

test("a chosen script file is never shell text", () => {
  for (const name of ["x;touch pwned.rb", "$(touch pwned).weird", "a b;touch pwned"]) {
    const line = commandLine(name, "file", false);
    assert.equal(line, shq(`./${name}`));
    inShell(`${line} 2>/dev/null || true`);
  }
});

test("script kinds: inline runs as written, a file runs with its program", () => {
  assert.equal(commandLine("echo a; echo b", "inline", false), "echo a; echo b");
  assert.equal(commandLine("git status", undefined, false), "git status");
  assert.equal(commandLine("a.js", "file", false), "node 'a.js'");
  assert.equal(commandLine("a.ps1", "file", true), "& './a.ps1'");
});

test("a prompt that starts with a dash is not read as a flag", () => {
  assert.equal(safePrompt("--yolo"), "\n--yolo");
  assert.equal(safePrompt("Fix"), "Fix");
  assert.deepEqual(agentStart(["claude"], "--yolo"), { argv: ["claude"], task: "\n--yolo" });
  assert.deepEqual(agentStart(["agy"], "x"), { argv: ["agy", "-i", "x"] });
  assert.deepEqual(agentStart(["claude"], ""), { argv: ["claude"] });
});

test("the run files never write the prompt as script source", () => {
  const source = readFileSync(join(import.meta.dirname, "../../mods/automations/shell.js"), "utf8");
  assert.match(source, /writeFile\(promptFile, safePrompt\(prompt\)\)/);
});

const inSh = (body, root) => {
  writeFileSync(join(root, "run.sh"), posixScript(body, {}, root));
  return execFileSync("sh", [join(root, "run.sh")], { encoding: "utf8", cwd: root });
};

function tempFolder(use) {
  const root = mkdtempSync(join(tmpdir(), "au-sh-"));
  try {
    use(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("a placeholder inside a command substitution is quoted for the substitution", () => {
  tempFolder((root) => {
    const prompt_file = join(root, "it's a $(touch pwned) prompt.md");
    writeFileSync(prompt_file, "do the task");
    const forms = [
      'show "$(cat {prompt_file})"', 'show "$(cat "{prompt_file}")"', 'show "$( (cat {prompt_file}) )"',
      'show "`cat {prompt_file}`"', 'show "$(printf %s "$(cat {prompt_file})")"', 'show "$(printf \')\' >/dev/null; cat {prompt_file})"',
    ];
    for (const form of forms) {
      const line = fillCommand(form, { prompt_file, run_dir: root }, false);
      assert.equal(inSh(`${ARGS}${line}`, root), "[do the task]", form);
    }
    const after = fillCommand('show "$(cat {prompt_file}) in {run_dir}"', { prompt_file, run_dir: root }, false);
    assert.equal(inSh(`${ARGS}${after}`, root), `[do the task in ${root}]`);
    const asked = fillCommand('show "$(printf %s {prompt})"', {}, false);
    assert.equal(inSh(`${ARGS}prompt='a  b $(touch pwned)'\n${asked}`, root), "[a  b $(touch pwned)]");
    assert.equal(existsSync(join(root, "pwned")), false);
  });
});

test("a chosen script file in the folder runs from the folder, not from PATH", () => {
  tempFolder((root) => {
    for (const name of ["check", "true", "my check.run"]) {
      writeFileSync(join(root, name), "#!/bin/sh\necho local\n", { mode: 0o755 });
      assert.equal(inSh(commandLine(name, "file", false), root), "local\n", name);
    }
  });
  assert.equal(commandLine("check", "file", true), "& './check'");
  assert.equal(commandLine("scripts/check", "file", false), "'scripts/check'");
  assert.equal(commandLine("/opt/check", "file", false), "'/opt/check'");
});
