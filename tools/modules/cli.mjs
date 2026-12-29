import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { herdrApp } from "./app.mjs";
import { list, status } from "./info.mjs";
import { add } from "./install.mjs";
import { addPreset, removePreset } from "./preset.mjs";
import { remove } from "./uninstall.mjs";

const USAGE = `herdr-modules list [module]
herdr-modules add <module...> [--place <place>] [--layout <name>] [--clone] [--no-keys] [--dry-run]
herdr-modules add --preset herdr-glow [--no-keys] [--dry-run]
herdr-modules remove <module...> [--place <place>] [--layout <name>] [--dry-run]
herdr-modules remove --preset herdr-glow [--dry-run]
herdr-modules status
Every command takes --home <dir> (default: $HERDR_APP_HOME, else ~/.config/herdr-app).`;

const FLAGS = {
  place: { type: "string" },
  layout: { type: "string" },
  home: { type: "string" },
  preset: { type: "string" },
  clone: { type: "boolean" },
  "no-keys": { type: "boolean" },
  "dry-run": { type: "boolean" },
  help: { type: "boolean" },
};

const COMMANDS = {
  list: (context, names) => list(context, names[0]),
  status: (context) => status(context),
  add: (context, names, options) => (options.preset ? addPreset(context, options.preset, options) : add(context, names, options)),
  remove: (context, names, options) => (options.preset ? removePreset(context, options.preset) : remove(context, names, options)),
};

export function contextFor(values, env = process.env) {
  const home = resolve(values.home ?? env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app"));
  return { repo: resolve(import.meta.dirname, "..", ".."), home, app: herdrApp(home), dryRun: values["dry-run"], now: () => new Date() };
}

export async function main(argv, write) {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: FLAGS, allowPositionals: true });
    const [command, ...names] = positionals;
    if (values.help || !Object.hasOwn(COMMANDS, command ?? "")) {
      write.out(USAGE);
      return values.help ? 0 : 1;
    }
    const lines = await COMMANDS[command](contextFor(values), names, { ...values, noKeys: values["no-keys"] });
    lines.forEach((line) => write.out(line));
    return 0;
  } catch (error) {
    if (!error.refused && !error.code?.startsWith("ERR_PARSE_ARGS")) throw error;
    write.err(error.message);
    return 1;
  }
}
