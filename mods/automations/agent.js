// Herdr gives the `task` to the agent as the last argument of `argv`. Some agents
// do not read a prompt from a bare argument: Antigravity (agy) reads it only after -i,
// and OpenCode reads it only after --prompt (a bare argument is a directory or subcommand).
const PROMPT_FLAG = { agy: "-i", opencode: "--prompt" };

// A prompt can start with script output or a commit subject; a leading dash would read as a flag.
export const safePrompt = (text) => {
  const s = String(text ?? "");
  return s.startsWith("-") ? `\n${s}` : s;
};

/** The `argv` and `task` fields for `space.new` or `tab.new` that start this agent with this first message. */
export function agentStart(argv, task) {
  const prog = String(argv?.[0] ?? "").split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, "").toLowerCase();
  const flag = prog === "opencode" && argv?.[1] === "run" ? null : PROMPT_FLAG[prog];
  const text = safePrompt(task);
  if (flag && text) return { argv: [...argv, flag, text] };
  return text ? { argv, task: text } : { argv };
}
