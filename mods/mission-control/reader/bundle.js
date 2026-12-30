// Another machine has no reader installed, so its files are joined into one program and sent
// as an argument of `node -e`. That works because every import is on one line and no two
// files declare the same top level name; a test runs the result.

/** In the order they are joined: a file after the ones it uses at load time. */
export const READER_FILES = ["mission", "store", "track", "claude", "codex", "transcripts", "databases", "locate", "list", "read", "main"];

const IMPORT = /^import \{([^}]*)\} from "([^"]+)";$/;

export function bundle(sources) {
  const imports = new Map();
  const code = [];
  for (const source of sources) {
    for (const line of source.replace(/^\s*\/\*\*[\s\S]*?\*\/\n/gm, "").split("\n")) {
      const found = IMPORT.exec(line);
      if (!found) {
        if (line.trim() && !line.trim().startsWith("//")) code.push(line.replace(/^export /, ""));
      } else if (found[2].startsWith("node:")) {
        const names = imports.get(found[2]) ?? new Set();
        found[1].split(",").map((name) => name.trim()).filter(Boolean).forEach((name) => names.add(name));
        imports.set(found[2], names);
      }
    }
  }
  const head = [...imports].map(([from, names]) => `import { ${[...names].join(", ")} } from "${from}";`);
  return [...head, ...code].join("\n");
}
