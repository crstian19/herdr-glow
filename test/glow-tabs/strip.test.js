import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenTabs, pageTarget } from "../../mods/glow-tabs/strip.js";

const GAP = 3;
const TEN = Array(10).fill(97); // One tab every 100 px.

const CASES = [
  ["everything fits", TEN, 0, 1000, { left: 0, right: 0 }],
  ["at the start", TEN, 0, 300, { left: 0, right: 7 }],
  ["in the middle", TEN, 400, 300, { left: 4, right: 3 }],
  ["at the end", TEN, 697, 300, { left: 7, right: 0 }],
  ["a tab cut in half counts as hidden", TEN, 50, 300, { left: 1, right: 7 }],
  ["a rounding pixel doesn't", TEN, 0.6, 299.5, { left: 0, right: 7 }],
  ["no tabs", [], 0, 300, { left: 0, right: 0 }],
  ["before the first layout", TEN, 0, 0, { left: 0, right: 0 }],
];

for (const [name, widths, offset, view, expected] of CASES) {
  test(`tabs out of view: ${name}`, () => assert.deepEqual(hiddenTabs(widths, GAP, offset, view), expected));
}

test("the counters go away once everything fits without them, and only then", () => {
  assert.deepEqual(hiddenTabs(TEN, GAP, 0, 930, 75), { left: 0, right: 0 });
  assert.deepEqual(hiddenTabs(TEN, GAP, 0, 900, 75), { left: 0, right: 1 });
});

test("a page to the right reveals as many tabs as fit, and stops at the last", () => {
  assert.equal(pageTarget("right", { left: 0, right: 7 }, 10), 5);
  assert.equal(pageTarget("right", { left: 6, right: 1 }, 10), 9);
});

test("a page to the left does the same, and stops at the first", () => {
  assert.equal(pageTarget("left", { left: 7, right: 0 }, 10), 4);
  assert.equal(pageTarget("left", { left: 2, right: 5 }, 10), 0);
});

test("paging always lands on a tab that was hidden on that side, whatever the strip looks like", () => {
  let seed = 7;
  const random = (max) => (seed = (seed * 48271) % 2147483647) % max;
  for (let run = 0; run < 5000; run++) {
    const widths = Array.from({ length: 1 + random(30) }, () => 40 + random(220));
    const total = widths.reduce((sum, w) => sum + w + GAP, -GAP);
    const view = 20 + random(900);
    const hidden = hiddenTabs(widths, GAP, random(Math.max(1, total - view)), view);
    assert.ok(hidden.left + hidden.right <= widths.length);
    if (hidden.left) assert.ok(pageTarget("left", hidden, widths.length) < hidden.left);
    const right = pageTarget("right", hidden, widths.length);
    if (hidden.right) assert.ok(right >= widths.length - hidden.right && right < widths.length);
  }
});
