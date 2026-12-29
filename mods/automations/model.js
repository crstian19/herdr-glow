// The shape of an automation. Pure: old data files must keep loading unchanged.

export const newId = (prefix = "") => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// kind: "none" | "file" (cmd is the path of a script) | "inline" (cmd is the script text).
const script = () => ({ kind: "none", cmd: "", timeout: 60 });

/** Only a path: one word (or one quoted text) on one line. */
export const looksLikeFile = (cmd) => /^(?:"[^"\n]+"|'[^'\n]+'|\S+\.[a-z0-9]+)$/i.test(String(cmd ?? "").trim());

/** A script with a kind. Old automations have no kind: it comes from the text. */
function normScript(s) {
  const x = { ...script(), ...(isObj(s) ? s : {}) };
  if (!["none", "file", "inline"].includes(s?.kind)) x.kind = !x.cmd.trim() ? "none" : looksLikeFile(x.cmd) ? "file" : "inline";
  if (x.kind === "none") x.cmd = "";
  return x;
}

/** A new automation with every field. */
export function blank() {
  return {
    id: newId("a"),
    name: "",
    enabled: true,
    agent: "claude",
    mode: "headless", // "headless" | "interactive"
    command: "", // headless: a custom command ({prompt}, {prompt_file}, {run_dir}); "" = the built-in one
    args: "", // more arguments for the agent
    folder: "",
    space: null, // a fixed space id (interactive), else the space that works in the folder
    prompt: "",
    trigger: {
      type: "manual", // "manual" | "schedule" | "agent" | "files" | "git"
      schedule: { kind: "daily", minutes: 60, time: "09:00", days: [1, 2, 3, 4, 5], cron: "0 9 * * 1-5" },
      agent: { statuses: ["done"], anyFolder: false, app: "" },
      files: { glob: "" },
      git: { commit: true, branch: false },
    },
    check: script(),
    pre: script(),
    post: script(),
    overlap: "skip", // "skip" | "queue" | "parallel"
    catchUp: false,
    tabEnd: "keep", // "keep" | "close-ok" | "close"
    timeout: 60, // minutes, for the agent
    notify: "failures", // "failures" | "all" | "skips" | "never"
    requireResult: false,
    updatedAt: Date.now(),
  };
}

export const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

/** Fills the missing fields of an automation from blank(), deep for the known objects. */
export function normalize(a) {
  const b = blank();
  if (!isObj(a)) return b;
  const t = isObj(a.trigger) ? a.trigger : {};
  return {
    ...b,
    ...a,
    id: typeof a.id === "string" && a.id ? a.id : b.id,
    trigger: {
      ...b.trigger,
      ...t,
      schedule: { ...b.trigger.schedule, ...(isObj(t.schedule) ? t.schedule : {}) },
      agent: { ...b.trigger.agent, ...(isObj(t.agent) ? t.agent : {}) },
      files: { ...b.trigger.files, ...(isObj(t.files) ? t.files : {}) },
      git: { ...b.trigger.git, ...(isObj(t.git) ? t.git : {}) },
    },
    check: normScript(a.check),
    pre: normScript(a.pre),
    post: normScript(a.post),
  };
}
