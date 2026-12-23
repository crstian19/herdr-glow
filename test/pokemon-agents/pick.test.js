import { test } from "node:test";
import assert from "node:assert/strict";
import { NAMES, COUNT, AVAILABLE, NO_SPRITE, GENERATION_ENDS } from "../../mods/pokemon-agents/names.js";
import { freePick, isShown, matches, generationOf, spriteScale, heightLimit, heightOf, MAX_SPRITE_HEIGHT } from "../../mods/pokemon-agents/pick.js";

test("the Dex goes up to Generation IX with one name per number", () => {
  assert.equal(COUNT, 1025);
  assert.equal(new Set(NAMES).size, COUNT);
  assert.equal(NAMES[150], "Mew");
  assert.equal(NAMES[905], "Sprigatito");
  assert.equal(NAMES[1024], "Pecharunt");
  assert.equal(GENERATION_ENDS.at(-1), COUNT);
});

test("Pokémon with no walking sprite are never handed out or offered", () => {
  assert.ok(NO_SPRITE.size > 0);
  for (const id of NO_SPRITE) {
    assert.ok(!isShown(id), `#${id}`);
    assert.ok(!AVAILABLE.includes(id));
  }
  assert.equal(AVAILABLE.length, COUNT - NO_SPRITE.size);
  assert.ok(!matches("").some((id) => NO_SPRITE.has(id)));
});

test("property: a new agent gets a shown Pokémon nobody uses, the same one for the same slot", () => {
  let seed = 11;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  for (let i = 0; i < 500; i++) {
    const used = new Set(Array.from({ length: rand(40) }, () => AVAILABLE[rand(AVAILABLE.length)]));
    const slot = rand(2 ** 31);
    const id = freePick(slot, used);
    assert.ok(isShown(id));
    assert.ok(!used.has(id));
    assert.equal(freePick(slot, used), id);
  }
});

test("new agents come from every generation, not only the first 151", () => {
  const gens = new Set();
  for (let slot = 0; slot < 5000; slot += 37) gens.add(generationOf(freePick(slot * 2654435761, new Set())));
  assert.deepEqual([...gens].sort(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("with every Pokémon taken, the slot's own one is shared", () => {
  assert.ok(isShown(freePick(5, new Set(AVAILABLE))));
});

test("search by name (accents optional), by number or by generation", () => {
  assert.deepEqual(matches("pikachu"), [25]);
  assert.deepEqual(matches("flabebe"), [669]);
  assert.deepEqual(matches("#906"), [906]);
  assert.deepEqual(matches("1025"), [1025]);
  const gen9 = matches("gen 9");
  assert.ok(gen9.length > 90 && gen9.every((id) => id >= 906 && id <= 1025));
  assert.deepEqual(matches("g1").length, 151);
});

test("sprites are doubled like the original 151, or drawn 1:1 when too tall for their size", () => {
  assert.equal(spriteScale(24, heightOf(25)), 2, "Pikachu");
  assert.equal(spriteScale(36, heightOf(321)), 2, "Wailord, 1:1 before: smaller than Pikachu");
  assert.equal(spriteScale(45, heightOf(487)), 2, "Giratina, 90px doubled, isn't drawn smaller than Rhydon");
  assert.equal(spriteScale(51, heightOf(95)), 1, "Onix, 102px doubled, would lose its head");
  assert.equal(spriteScale(31, heightOf(425)), 1, "Drifloon, 40cm, isn't drawn 62px tall");
  assert.equal(spriteScale(0, 1), 2);
  for (let h = 1; h < 200; h++) {
    for (const m of [0.1, 0.5, 0.8, 1.5, 14.5]) {
      const s = spriteScale(h, m);
      assert.ok(s === 1 || s === 2, "only whole steps keep the pixels even");
      assert.ok(h * s <= Math.max(heightLimit(m), h), `${h}px ${m}m`);
    }
  }
});

test("a bigger Pokémon is never given a smaller limit", () => {
  for (let dm = 1; dm < 200; dm++) assert.ok(heightLimit(dm / 10) <= heightLimit((dm + 1) / 10));
});

test("with generations off, the fallback pick keeps to the ones that are on", () => {
  for (let slot = 0; slot < 5000; slot += 37) assert.ok([1, 3].includes(generationOf(freePick(slot * 2654435761, new Set(), [2, 4, 5, 6, 7, 8, 9]))));
});
