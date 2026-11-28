import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { crushDatabases, crushMs, crushProject, readCrushMessage } from "../../mods/insights/core/crush.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const collector = path.join(here, "../..", "mods", "insights", "collector.mjs");

const T0 = 1772445600; // 2026-03-02T10:00:00Z, in seconds as Crush writes it

async function env() {
  const root = await mkdtemp(path.join(tmpdir(), "insights-crush-"));
  const home = path.join(root, "home");
  await mkdir(home, { recursive: true });
  return { root, home, store: path.join(root, "data", "insights.json") };
}

function snapshot(context) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [collector, "snapshot", "--store", context.store, "--home", context.home], {
      env: { ...process.env, TZ: "UTC" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr));
      else resolve(JSON.parse(stdout));
    });
  });
}

/** A database with Crush's own tables; sessions carry last-turn token columns that must be ignored. */
function crushDb(file, messages, sessionTokens = { prompt: 70732, completion: 268 }) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, parent_session_id TEXT, title TEXT NOT NULL, message_count INTEGER NOT NULL DEFAULT 0,
      prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0.0,
      updated_at INTEGER NOT NULL, created_at INTEGER NOT NULL, summary_message_id TEXT, todos TEXT);
    CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, role TEXT NOT NULL, parts TEXT NOT NULL DEFAULT '[]',
      model TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER, provider TEXT,
      is_summary_message INTEGER DEFAULT 0 NOT NULL);
  `);
  db.prepare("INSERT INTO sessions VALUES ('s1', NULL, 'synthetic', ?, ?, ?, 0, ?, ?, NULL, NULL)")
    .run(messages.length, sessionTokens.prompt, sessionTokens.completion, T0, T0);
  const insert = db.prepare("INSERT INTO messages (id, session_id, role, parts, model, created_at, updated_at, finished_at, provider) VALUES (?, 's1', ?, '[]', ?, ?, ?, ?, ?)");
  for (const m of messages) insert.run(m.id, m.role, m.model ?? null, m.created, m.created, m.finished ?? null, m.provider ?? null);
  db.close();
}

async function crushProjectAt(context, relative, messages) {
  const project = path.join(context.home, relative);
  const dataDir = path.join(project, ".crush");
  await mkdir(dataDir, { recursive: true });
  crushDb(path.join(dataDir, "crush.db"), messages);
  return { path: project, data_dir: dataDir };
}

async function writeProjects(context, projects) {
  const dir = path.join(context.home, ".local/share/crush");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "projects.json"), JSON.stringify({ projects }));
}

test("crushMs: Crush's seconds and documented milliseconds both become milliseconds", () => {
  assert.equal(crushMs(T0), T0 * 1000);
  assert.equal(crushMs(T0 * 1000), T0 * 1000);
  assert.deepEqual([crushMs(0), crushMs(null), crushMs(-5), crushMs("x")], [0, 0, 0, 0]);
});

test("readCrushMessage: one zero-token model call with its project; a bad time is malformed", () => {
  const db = "/work/repo/.crush/crush.db";
  assert.equal(crushProject(db), "/work/repo");
  const call = readCrushMessage({ id: "m1", session_id: "s1", provider: " nanbuilders ", model: "glm5.3", created_at: T0, finished_at: T0 + 7 }, db);
  assert.deepEqual(call, {
    id: "m1", created: T0 * 1000, completed: (T0 + 7) * 1000, session: "s1", provider: "nanbuilders", model: "glm5.3",
    project: "/work/repo", tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
  });
  assert.deepEqual(readCrushMessage({ id: "m2", session_id: "s1", created_at: 0 }, db), { malformed: true });
  assert.equal(readCrushMessage({ id: "m3", session_id: "s1", created_at: T0 }, db).model, "unknown");
});

test("crushDatabases: listed projects whose crush.db exists, once each; bad entries and files are ignored", async () => {
  const context = await env();
  const a = await crushProjectAt(context, "a", []);
  const projects = [a, a, { path: "/gone", data_dir: "/gone/.crush" }, { data_dir: "relative/.crush" }, null, { data_dir: 7 }];
  await writeProjects(context, projects);
  const file = path.join(context.home, ".local/share/crush/projects.json");
  assert.deepEqual(await crushDatabases(file), [path.join(a.data_dir, "crush.db")]);
  await writeFile(file, "{not json");
  assert.deepEqual(await crushDatabases(file), []);
  await writeFile(file, JSON.stringify({ projects: "nope" }));
  assert.deepEqual(await crushDatabases(file), []);
});

test("crush source: every assistant message is one call, tokens stay zero, durations are exact", async () => {
  const context = await env();
  const repo = await crushProjectAt(context, "work/repo", [
    { id: "u1", role: "user", created: T0 },
    { id: "a1", role: "assistant", provider: "nanbuilders", model: "deepseek-v4-flash", created: T0 + 1, finished: T0 + 4 },
    { id: "a2", role: "assistant", provider: "nanbuilders", model: "deepseek-v4-flash", created: T0 + 5, finished: T0 + 6 },
    { id: "a3", role: "assistant", provider: "zai", model: "glm-5.2", created: T0 + 7, finished: T0 + 17 },
    { id: "t1", role: "tool", created: T0 + 8 },
  ]);
  const other = await crushProjectAt(context, "notes", [
    { id: "b1", role: "assistant", provider: "helmcode", model: "qwen3.6", created: (T0 + 86400) * 1000, finished: (T0 + 86402) * 1000 },
  ]);
  await writeProjects(context, [repo, other, { path: "/gone", data_dir: "/gone/.crush" }]);

  const result = await snapshot(context);
  assert.equal(result.sourceStats.crush.status, "ok");
  assert.equal(result.sourceStats.crush.files, 2);
  const rows = result.rows.filter((row) => row.harness === "crush");
  const byModel = Object.fromEntries(rows.map((row) => [`${row.provider}/${row.model}`, row]));
  assert.deepEqual(Object.keys(byModel).sort(), ["helmcode/qwen3.6", "nanbuilders/deepseek-v4-flash", "zai/glm-5.2"]);
  const flash = byModel["nanbuilders/deepseek-v4-flash"];
  assert.equal(flash.messages, 2);
  assert.equal(flash.day, "2026-03-02");
  assert.equal(flash.project, repo.path);
  assert.equal(flash.tokens.total, 0, "Crush's last-turn session columns are not usage");
  assert.equal(flash.longestTaskMs, 3000);
  assert.equal(byModel["zai/glm-5.2"].longestTaskMs, 10000);
  assert.equal(byModel["helmcode/qwen3.6"].day, "2026-03-03");
  assert.equal(byModel["helmcode/qwen3.6"].project, other.path);
  assert.equal(rows.reduce((sum, row) => sum + row.tokens.total, 0), 0);

  const again = await snapshot(context);
  assert.equal(again.rows.filter((row) => row.harness === "crush").reduce((sum, row) => sum + row.messages, 0), 4, "a rescan does not count calls twice");
  assert.equal(again.stats.filesRead, 0, "unchanged databases are not reread");
});

test("crush source without projects.json is missing, not an error", async () => {
  const result = await snapshot(await env());
  assert.equal(result.sourceStats.crush.status, "missing");
  assert.equal(result.stats.errors, 0);
});
