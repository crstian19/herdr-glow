import assert from "node:assert/strict";
import { appendFileSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { advance } from "../../mods/mission-control/reader/read.mjs";
import { emptyTrack } from "../../mods/mission-control/reader/track.mjs";
import { TRANSCRIPTS } from "../../mods/mission-control/reader/transcripts.mjs";
import * as kit from "./_kit.mjs";

const home = kit.tempHome();
const fresh = (source) => ({ source, offset: 0, track: emptyTrack() });
const whole = (source) => advance(fresh(source), TRANSCRIPTS.claude).track;

const WITH_MULTIBYTE_CHARACTERS = [...kit.CLAUDE, { type: "user", timestamp: kit.iso(20), message: { content: "añade el botón 🚀 ahora" } }, kit.claudeCall(21, "z1", "Agent", { description: "日本語の確認" })];
const BYTES = Buffer.from(kit.jsonl(WITH_MULTIBYTE_CHARACTERS));

function mulberry32(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

it("reads the same in pieces as at once, wherever the bytes are cut", () => {
  const expected = whole(kit.write(join(home, "whole.jsonl"), BYTES));
  assert.equal(expected.latest.text, "añade el botón 🚀 ahora");
  for (let seed = 1; seed <= 150; seed++) {
    const next = mulberry32(seed);
    const file = kit.write(join(home, "pieces.jsonl"), "");
    let cache = fresh(file);
    for (let from = 0; from < BYTES.length;) {
      const size = 1 + Math.floor(next() ** 2 * 900);
      appendFileSync(file, BYTES.subarray(from, from + size));
      from += size;
      cache = JSON.parse(JSON.stringify(advance(cache, TRANSCRIPTS.claude, 1 + Math.floor(next() * 400))));
    }
    assert.deepEqual(cache.track, JSON.parse(JSON.stringify(expected)), `seed ${seed}`);
  }
});

it("leaves a half written last line for the next run", () => {
  const file = kit.write(join(home, "half.jsonl"), BYTES.subarray(0, BYTES.length - 10));
  const first = advance(fresh(file), TRANSCRIPTS.claude);
  assert.equal(first.offset, BYTES.lastIndexOf(10, BYTES.length - 2) + 1);
  appendFileSync(file, BYTES.subarray(BYTES.length - 10));
  assert.equal(advance(first, TRANSCRIPTS.claude).track.helpers.at(-1).text, "日本語の確認");
});

it("starts again when the file was truncated, rewritten longer or replaced", () => {
  const say = (content) => kit.jsonl([{ type: "user", message: { content } }]);
  const file = kit.write(join(home, "cut.jsonl"), say("first request, a long one"));
  let cache = advance(fresh(file), TRANSCRIPTS.claude);

  writeFileSync(file, say("short"));
  cache = advance(cache, TRANSCRIPTS.claude);
  assert.equal(cache.track.mission.request, "short");

  writeFileSync(file, say("rewritten in place and now much longer than before"));
  cache = advance(cache, TRANSCRIPTS.claude);
  assert.equal(cache.track.mission.request, "rewritten in place and now much longer than before");

  const other = kit.write(join(home, "other.jsonl"), readFileSync(file, "utf8").replace("rewritten", "replaced!") + say("and more"));
  renameSync(other, file);
  cache = advance(cache, TRANSCRIPTS.claude);
  assert.match(cache.track.mission.request, /^replaced!/);
  assert.equal(cache.offset, statSync(file).size);
});

it("reads past a huge line and skips broken ones", () => {
  const image = { type: "user", message: { content: [{ type: "image", data: "A".repeat(9 * 1024 * 1024) }, { type: "text", text: "what is this?" }] } };
  const file = kit.write(join(home, "huge.jsonl"), `{"type":"user",broken\nnull\n${JSON.stringify(image)}\n{"type":"user","message":{"content":"next"}}\n`);
  const { track, offset } = advance(fresh(file), TRANSCRIPTS.claude, 64 * 1024);
  assert.equal(track.mission.request, "what is this?");
  assert.equal(track.latest.text, "next");
  assert.equal(offset, statSync(file).size);
});

it("survives any shape a line can have, for every agent", () => {
  const next = mulberry32(7);
  const words = ["type", "message", "payload", "content", "role", "user", "tool_calls", "function_call", "ToolCall", "args", "name", "Agent", "task", "details", "toolCalls"];
  const value = (depth) => {
    const pick = Math.floor(next() * (depth > 3 ? 4 : 6));
    const word = () => words[Math.floor(next() * words.length)];
    if (pick < 4) return [null, 1, word(), true][pick];
    if (pick === 4) return [value(depth + 1), value(depth + 1)];
    return Object.fromEntries(Array.from({ length: 4 }, () => [word(), value(depth + 1)]));
  };
  const file = kit.write(join(home, "noise.jsonl"), kit.jsonl(Array.from({ length: 3000 }, () => value(0))));
  for (const reader of Object.values(TRANSCRIPTS)) assert.doesNotThrow(() => advance(fresh(file), reader));
});
