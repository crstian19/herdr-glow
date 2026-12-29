// Shell text of the runner: everything that turns a path, a value or a prompt into script
// source. No host calls, so the tests run the generated lines in a real shell.

// PowerShell also takes the curly quotes ‘ ’ ‚ ‛ as single quotes: they are doubled too.
export const psq = (s) => `'${String(s ?? "").replace(/['\u2018-\u201B]/g, "$&$&")}'`;
export const shq = (s) => `'${String(s ?? "").replace(/'/g, `'\\''`)}'`;
export const quoteFor = (win) => (win ? psq : shq);

/** Splits a command line into words. Quotes ("a b", 'a b') keep spaces. */
export function splitArgs(text) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(text ?? "")))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

/** HERDR_AUTO_<NAME> lines for the shell. */
export function envLines(env, win) {
  return Object.entries(env).map(([k, v]) => {
    const name = `HERDR_AUTO_${k.toUpperCase().replace(/\W/g, "_")}`;
    return win ? `$env:${name} = ${psq(v)}` : `export ${name}=${shq(v)}`;
  }).join("\n");
}

const EXT_RUNNER = { py: "python", js: "node", mjs: "node" };

/**
 * The shell line for a script. kind "inline": the text runs as it is. kind "file": the text is
 * the path of a script, which runs with its program. No kind (old data): a single word with an
 * extension is a file.
 */
export function commandLine(cmd, kind, win) {
  const quote = quoteFor(win);
  const text = String(cmd ?? "").trim();
  if (kind === "inline") return text;
  const m = /^(?:"([^"]+)"|'([^']+)'|(\S+))$/.exec(text);
  const word = m ? (m[1] ?? m[2] ?? m[3]) : null;
  const file = kind === "file" ? (word ?? text) : word;
  const ext = file ? (/\.([a-z0-9]+)$/i.exec(file)?.[1] ?? "").toLowerCase() : "";
  if (!file) return text;
  const direct = win ? `& ${psq(file)}` : shq(file);
  // A chosen file is never shell text, whatever its name holds.
  if (!ext) return kind === "file" ? direct : text;
  // Not Windows: the wrapper runs in bash when bash exists, so $BASH is its path; else sh.
  if (ext === "sh" || ext === "bash") return win ? `bash ${quote(file)}` : `"\${BASH:-sh}" ${quote(file)}`;
  // Linux and macOS often have only python3.
  if (ext === "py" && !win) return `"$(command -v python3 || echo python)" ${quote(file)}`;
  if (EXT_RUNNER[ext]) return `${EXT_RUNNER[ext]} ${quote(file)}`;
  if (ext === "ps1") return win ? `& ${psq(file)}` : `pwsh -NoProfile -File ${shq(file)}`;
  return win || kind === "file" ? direct : text;
}

// The text for one placeholder inside a custom command, given the quotes around it.
function placed(name, value, open, win) {
  if (!win) {
    const word = name === "prompt" ? '"$prompt"' : shq(value);
    return open ? `${open}${word}${open}` : word;
  }
  if (name === "prompt") return open === '"' ? "$($prompt)" : "$prompt";
  if (open === '"') return String(value).replace(/[`$"\u201C-\u201E]/g, "`$&");
  if (open === "'") return psq(value).slice(1, -1);
  return psq(value);
}

/**
 * Puts {prompt}, {prompt_file} and {run_dir} into a custom command. Each stays one quoted
 * word even when the person wrote quotes around it: an unquoted prompt would split into
 * arguments of the agent.
 */
export function fillCommand(command, values, win) {
  const escape = win ? "`" : "\\";
  let open = "";
  let out = "";
  const text = String(command);
  for (let i = 0; i < text.length;) {
    const hit = /^\{(prompt|prompt_file|run_dir)\}/.exec(text.slice(i, i + 13));
    if (hit) {
      // PowerShell cannot close and reopen quotes inside a word: quotes that wrap only the
      // placeholder go away.
      const wraps = win && open && out.endsWith(open) && text[i + hit[0].length] === open;
      if (wraps) {
        out = out.slice(0, -1) + placed(hit[1], values[hit[1]], "", win);
        open = "";
        i += hit[0].length + 1;
      } else {
        out += placed(hit[1], values[hit[1]], open, win);
        i += hit[0].length;
      }
      continue;
    }
    const c = text[i];
    if (c === escape && open !== "'") {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (open === c) open = "";
    else if (!open && (c === '"' || c === "'")) open = c;
    out += c;
    i += 1;
  }
  return out;
}

// The built-in headless command of each agent. {prompt} is the prompt; {run_dir} the run folder.
export const HEADLESS = {
  claude: ["claude", "-p", "{prompt}", "--add-dir", "{run_dir}"],
  codex: ["codex", "exec", "--skip-git-repo-check", "{prompt}"],
  gemini: ["gemini", "-p", "{prompt}"],
  opencode: ["opencode", "run", "{prompt}"],
  copilot: ["copilot", "-p", "{prompt}"],
};

/** The shell line of the headless agent (without the output redirect). */
export function headlessLine({ key, command, args, promptFile, dir }, win) {
  const quote = quoteFor(win);
  const extra = splitArgs(args).map(quote).join(" ");
  const tail = extra ? ` ${extra}` : "";
  if (String(command ?? "").trim()) return `${fillCommand(command.trim(), { prompt_file: promptFile, run_dir: dir }, win)}${tail}`;
  const words = HEADLESS[key];
  if (!words) return null;
  const promptVar = win ? "$prompt" : '"$prompt"';
  const [prog, ...rest] = words.map((w) => (w === "{prompt}" ? promptVar : w === "{run_dir}" ? quote(dir) : quote(w)));
  return `${win ? `& ${prog}` : prog} ${rest.join(" ")}${tail}`;
}

/** The lines of a POSIX script: the variables, the folder, the body. */
export const posixScript = (body, env, folder) => [envLines(env, false), `cd -- ${shq(folder)} || exit 1`, body, ""].join("\n");

/** The lines of a PowerShell script. */
export const powershellScript = (body, env, folder) => [
  "$ErrorActionPreference = 'Continue'",
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  envLines(env, true),
  `Set-Location -LiteralPath ${psq(folder)}`,
  "$global:LASTEXITCODE = 0",
  body,
  "if ($LASTEXITCODE) { exit $LASTEXITCODE }",
  "if (-not $?) { exit 1 }",
  "exit 0",
  "",
].join("\n");
