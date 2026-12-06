const clean = (s) => (typeof s === "string" ? s : "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}~/]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const lastPart = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || null;

const isShellPromptTitle = (t) => /^[\w.-]+@[\w.-]+(:|$)/.test(t) || /^[~/]\S*$/.test(t);

function telling(text, program) {
  const t = clean(text);
  if (!t || isShellPromptTitle(t)) return null;
  const low = t.toLowerCase();
  if (low === program?.name?.toLowerCase() || low === program?.key?.toLowerCase()) return null;
  return t;
}

function task(agent, panes) {
  return clean(agent.pane_name)
    || telling(agent.title, agent.program)
    || telling(agent.tab_name, agent.program)
    || lastPart(panes.find((p) => p.pane === agent.pane)?.cwd ?? "")
    || null;
}

function findAgent(p, agents) {
  const terminal = p.action?.args?.terminal ?? p.action?.args?.address;
  if (terminal) return agents.find((a) => a.address === terminal) ?? null;
  const named = agents.filter((a) => a.program?.name && p.title?.startsWith(`${a.program.name} `));
  return named.sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))[0] ?? null;
}

const URGENCY_KEEPS_INFO_ON_SCREEN = { error: "critical", warning: "normal", success: "normal", info: "normal" };

function bodyOf(p, agent, title) {
  if (!title) return String(p.body ?? "");
  const head = [p.title, agent.space_name].filter(Boolean).join(" · ");
  return p.body ? `${head}\n${p.body}` : head;
}

function iconOf(p, agent, appHome) {
  const raw = p.icon ?? agent?.program?.icon;
  if (typeof raw !== "string" || !raw) return null;
  return raw.startsWith("/") || !appHome ? raw : `${appHome}/${raw}`;
}

export function notice(p, agents = [], panes = [], appHome = "") {
  const agent = findAgent(p, agents);
  const title = agent ? task(agent, panes) : null;
  return {
    summary: String(title ?? p.title ?? "Herdr"),
    body: bodyOf(p, agent, title),
    icon: iconOf(p, agent, appHome),
    urgency: URGENCY_KEEPS_INFO_ON_SCREEN[p.level] ?? "normal",
    timeout: Number.isFinite(p.timeout) ? p.timeout : null,
    focus: p.action?.name ? { name: p.action.name, args: p.action.args ?? {} } : null,
  };
}

export function notifySendArgs(n) {
  const args = ["--app-name=Herdr", `--urgency=${n.urgency}`];
  if (n.icon) args.push(`--icon=${n.icon}`);
  if (n.timeout != null) args.push(`--expire-time=${n.timeout}`);
  args.push("--", n.summary, n.body);
  return args;
}

export const WAIT_FOR_CLICK_DETACHED = [
  "exec </dev/null >/dev/null 2>&1",
  "cmd=$1; json=$2; shift 2",
  'notify-send --help | grep -q -- --action || exec notify-send "$@"',
  '[ "$(notify-send --wait --action=default=Open "$@")" = default ] && exec herdr-app do "$cmd" "$json"',
].join("\n");

export function command(n) {
  const args = notifySendArgs(n);
  if (!n.focus) return ["notify-send", args];
  return ["setsid", ["-f", "sh", "-c", WAIT_FOR_CLICK_DETACHED, "sh", n.focus.name, JSON.stringify(n.focus.args), ...args]];
}
