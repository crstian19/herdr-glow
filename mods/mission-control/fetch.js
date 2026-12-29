// Gets the state of one terminal, here or on another machine. The host's functions come as
// arguments, so this runs in tests.

const TIMEOUT_MS = 10_000;
export const NO_NODE = "Node.js is needed here to read this agent.";

/** A rejection means the program could not start, unless it says it ran out of time. */
const timedOut = (error) => /tim(?:ed?)[ -]?out/i.test(String(error?.message ?? error));

const printed = (stdout) => {
  try {
    const { problem } = JSON.parse(stdout);
    if (typeof problem === "string") return { raw: "", problem };
  } catch {}
  return { raw: stdout };
};

async function here(exec, script, id) {
  let result;
  try {
    result = await exec("node", [script, id], { timeout: TIMEOUT_MS });
  } catch (error) {
    return timedOut(error) ? null : { raw: "", problem: NO_NODE };
  }
  if (result.code === 127) return { raw: "", problem: NO_NODE };
  return result.code === 0 ? printed(result.stdout) : null;
}

/** The reader goes along as an argument; without Node there, only pi's own file can be read. */
async function there(exec, source, { machine, id, path }) {
  const options = { on: machine, timeout: TIMEOUT_MS };
  try {
    const result = await exec("node", ["--input-type=module", "-e", await source(), id], options);
    if (result.code === 0) return printed(result.stdout);
  } catch {
    // No node, or no machine: `cat` tells which.
  }
  try {
    const result = await exec("cat", [path], options);
    return { raw: result.code === 0 ? result.stdout : "" };
  } catch {
    return null;
  }
}

/**
 * `{raw, problem?}`, or null to keep what was there (a slow or unreachable machine).
 * `place` is what `locate` returns; `script` the local reader and `source` gives the bundled one.
 */
export const fetchState = (exec, place, { script, source }) =>
  (place.machine ? there(exec, source, place) : here(exec, script, place.id));
