#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { argv, exit } from 'node:process';

const COPIES = {
  'anim.js': ['glow-agents', 'glow-pane'],
  'contrast.js': ['glow', 'glow-agents', 'glow-pane'],
  'label.js': ['glow-switcher', 'glow-tabs'],
};

const root = resolve(argv.find((a) => a.startsWith('--root='))?.slice('--root='.length) ?? join(import.meta.dirname, '..'));
const check = argv.includes('--check');
const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);

const stale = Object.entries(COPIES).flatMap(([file, mods]) => {
  const want = `// copied from shared/${file}: edit it there, then run node tools/shared.mjs\n${readFileSync(join(root, 'shared', file), 'utf8')}`;
  return mods.map((mod) => `mods/${mod}/${file}`).filter((copy) => {
    if (read(join(root, copy)) === want) return false;
    if (!check) writeFileSync(join(root, copy), want);
    return true;
  });
});

for (const copy of stale) console.log(`${check ? 'differs' : 'wrote'}: ${copy}`);
if (check && stale.length) exit(1);
