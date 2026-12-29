// Which new terminal is the one an interactive run asked for. Herdr gives no id back, and other
// terminals (a sub-agent, a tab the person opens) can appear at the same time. Pure.

const program = (word) => String(word ?? "").split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, "");

// The words asked for, in a row: Herdr may start the agent through a login shell.
const runs = (argv, asked) => (argv ?? []).some((_, at) => asked.every((word, i) => (i ? argv[at + i] === word : program(argv[at]) === program(word))));

/**
 * The terminals that can be the agent started with `start` ({ argv, task }) in `folder`: new,
 * on this computer, without a parent, in that folder, with those words. 1 answer is certain.
 */
export function launched(list, { before, start, folder, norm }) {
  const asked = start.task ? [...start.argv, start.task] : start.argv;
  return list.filter((t) => !before.has(t.address) && !String(t.address).includes("/") && !t.parent && !t.labels?.automation
    && norm(t.cwd) === folder && (runs(t.argv, asked) || runs(t.foreground?.argv, asked)));
}
