// What the sync accepts from its config file and from the server. Pure.
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

// The document's address in the curl config file. The file may only say `url`, `user` and `cacert`,
// one per line: anything else could make curl send the password somewhere this didn't check.
const LINE = /^[ \t]*(?:--)?(url|user|cacert)(?:[ \t]*[=:][ \t]*|[ \t]+)("(?:[^"\\]|\\.)*"|[^"\s]+)[ \t]*$/;

export function addressIn(text) {
  const lines = text.split(/\r?\n/).map((line, i) => ({ line, n: i + 1 })).filter(({ line }) => line.trim() && !line.trim().startsWith("#"));
  const said = lines.map(({ line, n }) => {
    const m = LINE.exec(line);
    if (!m) throw new Error(`Line ${n} of the sync file isn't understood. It takes url = "…" and user = "…", with comments on their own lines.`);
    return { key: m[1], value: m[2].replace(/^"|"$/g, "") };
  });
  const urls = said.filter((s) => s.key === "url").map((s) => s.value);
  if (urls.length !== 1 || /[\\\s]/.test(urls[0])) throw new Error("The sync file needs one line like: url = \"https://…/pokemon/game\"");
  let url;
  try { url = new URL(urls[0]); } catch { throw new Error("The address in the sync file isn't valid."); }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL.has(url.hostname))) throw new Error("The address in the sync file must start with https://");
  if (url.username || url.password) throw new Error("Write the user in its own line of the sync file: user = \"name:password\"");
  if (url.pathname.split("/").filter(Boolean).length < 2) throw new Error("The address in the sync file must end in /database/document");
  return url.href;
}

export function readAnswer(out) {
  const cut = out.lastIndexOf("\n");
  let body = null;
  try { body = JSON.parse(out.slice(0, cut)); } catch {}
  return { status: Number(out.slice(cut + 1)), body };
}

export function explain(status, body) {
  if (status === 401 || status === 403) return "The server doesn't accept this user and password.";
  if (status === 404 && body?.error === "not_found") return "The server doesn't have that database.";
  return `The server answered ${status || "nothing"}.`;
}
