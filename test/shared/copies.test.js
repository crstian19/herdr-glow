import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const check = (...args) => spawnSync(process.execPath, [join(ROOT, 'tools', 'shared.mjs'), '--check', ...args], { encoding: 'utf8' });

test('every copy in mods/ matches its source in shared/', () => {
  const run = check();
  assert.equal(run.status, 0, run.stdout);
});

test('the check fails on a copy that was edited by hand', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shared-'));
  try {
    cpSync(join(ROOT, 'shared'), join(dir, 'shared'), { recursive: true });
    for (const mod of ['glow', 'glow-agents', 'glow-pane', 'glow-switcher', 'glow-tabs']) cpSync(join(ROOT, 'mods', mod), join(dir, 'mods', mod), { recursive: true });
    assert.equal(check(`--root=${dir}`).status, 0);
    appendFileSync(join(dir, 'mods', 'glow-pane', 'anim.js'), 'export const own = 1;\n');
    const run = check(`--root=${dir}`);
    assert.equal(run.status, 1);
    assert.match(run.stdout, /mods\/glow-pane\/anim\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
