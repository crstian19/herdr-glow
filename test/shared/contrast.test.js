import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrast, gradient, legible } from '../../shared/contrast.js';

const glow = JSON.parse(readFileSync(join(import.meta.dirname, '../../themes/herdr-glow.json'), 'utf8'));
const theme = { ...glow.colors, background: glow.background, foreground: glow.foreground };

test('Herdr Glow keeps its gradient as it is', () => {
  for (const background of [theme.chrome, theme.background]) assert.deepEqual(gradient(theme, background), [theme.accent, theme.solid]);
});

test('a colour close to a light background is pulled until it reads', () => {
  for (const color of ['#FFFFFF', '#F4F4F4', '#FFE9A8', '#EEEEFF']) {
    assert.ok(contrast(legible(color, '#FFFFFF', '#111111'), '#FFFFFF') >= 2, color);
  }
});

test('a colour that is not hex is left alone', () => {
  assert.equal(legible('red', '#FFFFFF', '#000000'), 'red');
});
