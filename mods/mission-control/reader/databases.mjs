// OpenCode and Crush keep their sessions in SQLite. The file is opened read-only and only
// the rows of one session that matter are asked for.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { args, asked, emptyTrack, endHelpers, finished, plain, ranCommand, record, records, retitle, setTasks, startHelper, string, userSaid } from "./track.mjs";

async function withDatabase(file, work) {
  if (!existsSync(file)) return undefined;
  // Loaded here so that the other agents do not need a Node with SQLite.
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 500");
    return work((sql, ...values) => db.prepare(sql).all(...values));
  } finally {
    db.close();
  }
}

/** Crush writes seconds, although its schema says milliseconds. */
const millis = (value) => (Number(value) < 1e12 ? Number(value) * 1000 : Number(value)) || 0;

const PART_TYPE = "json_extract(p.data, '$.type')";
const PART_TOOL = "json_extract(p.data, '$.tool')";

/** `session` is an id, or nothing to take the latest one of the folder since `since`. */
export const readOpencode = (home, session, cwd, since) =>
  withDatabase(join(home, ".local/share/opencode/opencode.db"), (query) => {
    const [row] = session
      ? query("SELECT id, title, time_updated FROM session WHERE id = ?", session)
      : query("SELECT id, title, time_updated FROM session WHERE directory = ? AND parent_id IS NULL AND time_updated >= ? ORDER BY time_updated DESC LIMIT 1", cwd, since);
    if (!row) return undefined;
    const track = emptyTrack();
    const parts = query(
      `SELECT p.data, p.time_created AS at FROM part p JOIN message m ON m.id = p.message_id
       WHERE p.session_id = ? AND ((${PART_TYPE} = 'text' AND json_extract(m.data, '$.role') = 'user')
         OR (${PART_TYPE} = 'tool' AND ${PART_TOOL} IN ('todowrite', 'question', 'bash', 'task')))
       ORDER BY p.time_created, p.id`,
      string(row.id),
    );
    for (const part of parts) opencodePart(track, args(part.data), Number(part.at));
    if (!track.mission.tasks.length) setTasks(track, query("SELECT content, status FROM todo WHERE session_id = ? ORDER BY position", string(row.id)), millis(row.time_updated));
    // Until it names the session, OpenCode calls it "New session - <date>".
    if (!string(row.title).startsWith("New session")) retitle(track, row.title);
    track.updatedAt = millis(row.time_updated);
    return track;
  });

function opencodePart(track, part, at) {
  if (part.type === "text") {
    if (part.synthetic !== true) userSaid(track, string(part.text), at);
    return;
  }
  const { status, input, output, time } = record(part.state);
  const id = string(part.callID);
  const fields = record(input);
  const over = status === "completed" || status === "error";
  if (part.tool === "todowrite") setTasks(track, fields.todos, at);
  else if (part.tool === "bash") ranCommand(track, id, string(fields.command));
  else if (part.tool === "task") {
    startHelper(track, id, string(fields.description), millis(time?.start) || at);
    if (over) endHelpers(track, (helper) => helper.id === id, millis(time?.end) || at);
  } else if (status === "running") asked(track, id, fields, at);
  if (over) finished(track, id, plain(output), at);
}

export const readCrush = (file, session, since) =>
  withDatabase(file, (query) => {
    const [row] = session
      ? query("SELECT * FROM sessions WHERE id = ?", session)
      : query("SELECT * FROM sessions WHERE parent_session_id IS NULL ORDER BY updated_at DESC LIMIT 1");
    // Seconds on both sides: the session can start within the second its process did.
    if (!row || (!session && millis(row.updated_at) < Math.floor(since / 1000) * 1000)) return undefined;
    const track = emptyTrack();
    const messages = query(
      `SELECT role, parts, created_at FROM messages WHERE session_id = ?
       AND (role = 'user' OR parts LIKE '%"name":"todos"%' OR parts LIKE '%"name":"agent"%' OR parts LIKE '%pr create%' OR parts LIKE '%mr create%' OR parts LIKE '%/pull/%' OR parts LIKE '%/merge_requests/%')
       ORDER BY created_at, rowid`,
      string(row.id),
    );
    for (const message of messages) crushMessage(track, message);
    if (!track.mission.tasks.length) setTasks(track, row.todos, millis(row.updated_at));
    if (row.title !== "Untitled Session") retitle(track, row.title);
    track.updatedAt = millis(row.updated_at);
    return track;
  });

function crushCall(track, data, at) {
  const id = string(data.id);
  if (data.name === "todos") setTasks(track, args(data.input).todos, at);
  else if (data.name === "bash") ranCommand(track, id, string(args(data.input).command));
  else if (data.name === "agent") startHelper(track, id, string(args(data.input).prompt), at);
}

function crushMessage(track, message) {
  const at = millis(message.created_at);
  let parts;
  try {
    parts = JSON.parse(string(message.parts));
  } catch {
    return;
  }
  for (const part of records(parts)) {
    const data = record(part.data);
    if (part.type === "text" && message.role === "user") userSaid(track, string(data.text), at);
    else if (part.type === "tool_call") crushCall(track, data, at);
    else if (part.type === "tool_result") {
      finished(track, string(data.tool_call_id), string(data.content), at);
      endHelpers(track, (helper) => helper.id === data.tool_call_id, at);
    }
  }
}
