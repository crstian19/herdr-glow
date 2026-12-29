import { main } from "./read.mjs";

// The last word: `node reader/main.mjs t7` here, `node -e <bundle> t7` on another machine.
await main(process.argv.at(-1));
