// Crush (charmbracelet/crush) keeps one SQLite database per project at
// <project>/.crush/crush.db and lists the projects in
// ~/.local/share/crush/projects.json. Its session token columns hold only the
// last turn's context size (overwritten every call), so they are not usage.
// Insights counts what Crush does record exactly: each assistant message is
// one model call, with its provider, model, project and duration. Token
// fields stay zero rather than inventing totals.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

export const CRUSH_PROJECTS_FILE = "projects.json";
export const CRUSH_DB_FILE = "crush.db";
export const CRUSH_QUERY =
  "SELECT id, session_id, provider, model, created_at, finished_at FROM messages WHERE role = 'assistant'";

const MS_THRESHOLD = 1e12;

const isFileAt = async (file) => {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
};

/** The crush.db of every project listed in Crush's projects.json that still exists. */
export async function crushDatabases(projectsFile) {
  let projects;
  try {
    projects = JSON.parse(await readFile(projectsFile, "utf8"))?.projects;
  } catch {
    return [];
  }
  if (!Array.isArray(projects)) return [];
  const candidates = projects
    .map((project) => project?.data_dir)
    .filter((dir) => typeof dir === "string" && path.isAbsolute(dir))
    .map((dir) => path.join(dir, CRUSH_DB_FILE));
  const unique = [...new Set(candidates)];
  const present = await Promise.all(unique.map(isFileAt));
  return unique.filter((_, index) => present[index]).sort();
}

/** Crush writes seconds although its schema says milliseconds; accept both. */
export function crushMs(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.floor(number < MS_THRESHOLD ? number * 1000 : number);
}

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : "unknown");

/** The project folder that owns <project>/.crush/crush.db. */
export const crushProject = (dbPath) => path.dirname(path.dirname(dbPath));

/** One assistant message row → one zero-token model call, or a malformed marker. */
export function readCrushMessage(record, dbPath) {
  const created = crushMs(record.created_at);
  if (created <= 0 || !Number.isFinite(new Date(created).getTime())) return { malformed: true };
  return {
    id: String(record.id),
    created,
    completed: crushMs(record.finished_at),
    session: String(record.session_id ?? "unknown"),
    provider: text(record.provider),
    model: text(record.model),
    project: crushProject(dbPath),
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
  };
}
