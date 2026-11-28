import test from "node:test";
import assert from "node:assert/strict";
import {
  buildModelSeries, buildSeries, efficiencySeries, projectRanking, providerSplit, rowCost, weekdayPattern,
} from "../../mods/insights/analytics.js";

const row = (over = {}) => ({
  day: "2026-11-20", session: "s1", harness: "omp", provider: "nanbuilders", model: "glm5.3-flash", project: "/home/u/Dev/app",
  tokens: { input: 100, output: 50, cacheRead: 800, cacheWrite: 50, reasoning: 0, total: 1000 }, messages: 2, activeMs: 60000, longestTaskMs: 60000,
  ...over,
});
const tokens = (input, output, cacheRead = 0, cacheWrite = 0) => ({ input, output, cacheRead, cacheWrite, reasoning: 0, total: input + output + cacheRead + cacheWrite });

test("buildSeries groups any dimension weekly; buildModelSeries keeps grouping by model", () => {
  const rows = [row(), row({ harness: "claude", model: "claude-opus-5-5" }), row({ day: "2026-11-10", harness: "crush", tokens: tokens(0, 0), messages: 5 })];
  const byHarness = buildSeries(rows, { key: (r) => r.harness, endDay: "2026-11-27", weeks: 4 });
  assert.deepEqual(byHarness.models, ["claude", "omp", "crush"]);
  assert.equal(byHarness.windowTotal, 2000);
  assert.deepEqual(buildModelSeries(rows, { endDay: "2026-11-27", weeks: 4 }).models, ["claude-opus-5-5", "glm5.3-flash"]);
});

test("projectRanking: tokens, share, time, calls, sessions, dominant harness/model and a weekly sparkline", () => {
  const rows = [
    row(),
    row({ session: "s2", harness: "claude", model: "claude-opus-5-5", tokens: tokens(10, 10, 3000, 0), activeMs: 30000 }),
    row({ project: "/home/u", tokens: tokens(5, 5), messages: 1 }),
    row({ project: "/home/u/Dev/calls", harness: "crush", tokens: tokens(0, 0), messages: 9 }),
  ];
  const old = row({ day: "2026-10-01", tokens: tokens(7, 3) });
  const ranking = projectRanking(rows, { endDay: "2026-11-27", weeks: 12, home: "/home/u", sparkRows: [...rows, old] });
  assert.deepEqual(ranking.entries.map((e) => e.name), ["app", "~", "calls"]);
  const app = ranking.entries[0];
  assert.equal(app.tokens, 4020);
  assert.equal(app.sessions, 2);
  assert.equal(app.messages, 4);
  assert.equal(app.activeMs, 90000);
  assert.equal(app.topHarness, "claude");
  assert.equal(app.topModel, "claude-opus-5-5");
  assert.equal(Math.round(app.share * 1000), Math.round((4020 / 4030) * 1000));
  assert.equal(app.spark.length, 12);
  assert.equal(app.spark.reduce((a, b) => a + b, 0), 4030, "the sparkline reads all dates, not only the period");
  const calls = ranking.entries[2];
  assert.deepEqual([calls.tokens, calls.messages, calls.topHarness], [0, 9, "crush"], "call-only projects still rank");
});

test("rowCost: per-million prices; cache read falls back to input, cache write to input; null without a price", () => {
  const r = row({ tokens: tokens(1_000_000, 1_000_000, 2_000_000, 1_000_000) });
  assert.equal(rowCost(r, { input: 1, output: 4, cacheRead: 0.1, cacheWrite: 1.25 }), 1 + 4 + 0.2 + 1.25);
  assert.equal(rowCost(r, { input: 2, output: 8 }), 2 + 8 + 4 + 2);
  assert.equal(rowCost(r, null), null);
});

test("providerSplit: shares and costs per provider; unpriced tokens are counted, never priced at zero", () => {
  const rows = [
    row({ provider: "anthropic", model: "claude-opus-5-5", tokens: tokens(1_000_000, 0) }),
    row({ provider: "nanbuilders", model: "mystery", tokens: tokens(3_000_000, 0) }),
  ];
  const split = providerSplit(rows, { priceFor: (r) => (r.model === "claude-opus-5-5" ? { input: 5, output: 25 } : null) });
  assert.deepEqual(split.entries.map((e) => e.provider), ["nanbuilders", "anthropic"]);
  assert.equal(split.totalCost, 5);
  assert.equal(split.unpricedTokens, 3_000_000);
  assert.equal(split.entries[0].share, 0.75);
  assert.equal(split.entries[0].cost, 0);
  assert.equal(split.entries[0].unpricedTokens, 3_000_000);
});

test("efficiencySeries: hit rate, output per input and tokens per call per week; call-only rows are ignored", () => {
  const rows = [
    row({ tokens: tokens(100, 50, 800, 50), messages: 2 }),
    row({ harness: "crush", tokens: tokens(0, 0), messages: 50 }),
  ];
  const weeks = efficiencySeries(rows, { endDay: "2026-11-27", weeks: 2 }).weeks;
  assert.equal(weeks.length, 2);
  const week = weeks.find((w) => w.hitRate != null);
  assert.equal(week.hitRate, 800 / 900);
  assert.equal(week.outputPerInput, 50 / 950);
  assert.equal(week.tokensPerCall, 500);
  assert.deepEqual(weeks.find((w) => w !== week), { start: weeks.find((w) => w !== week).start, hitRate: null, outputPerInput: null, tokensPerCall: null });
});

test("weekdayPattern: averages over every calendar day, ordered from the week start", () => {
  const rows = [row({ day: "2026-11-23", tokens: tokens(700, 0), messages: 7 }), row({ day: "2026-11-30", tokens: tokens(100, 0), messages: 1 })];
  const pattern = weekdayPattern(rows, { start: "2026-11-23", end: "2026-12-06", weekStartsOn: 1 });
  assert.deepEqual(pattern.entries.map((e) => e.name), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(pattern.entries[0].days, 2);
  assert.equal(pattern.entries[0].avgTokens, 400);
  assert.equal(pattern.entries[0].avgCalls, 4);
  assert.equal(pattern.entries[1].avgTokens, 0);
  assert.equal(pattern.max, 400);
});

test("list prices match the logged model names; unknown and local models stay unpriced", async () => {
  const { listPriceFor, formatUsd } = await import("../../mods/insights/analytics.js");
  const price = (model) => listPriceFor({ model });
  assert.deepEqual(price("crstian-deepseek-v4-flash"), { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0.3 });
  assert.equal(price("claude-opus-5-5").output, 20);
  assert.equal(price("claude-opus-4-8").output, 25);
  assert.equal(price("glm5.3-flash").input, 0.15);
  assert.equal(price("glm5.3").input, 1.4);
  assert.equal(price("crstian-kimi-k3.1-pro").output, 10);
  assert.equal(price("gpt-5.4").input, 2.5);
  assert.equal(price("gpt-5.4-mini").input, 0.75);
  for (const model of ["glm-5-turbo", "glm-4.7-flash:bf16", "qwen3.6", "mimo-v2.5", "minimax-m2.5-free", "unsloth/Qwen3.8-27B-NVFP4", "unknown", ""]) {
    assert.equal(price(model), null, model);
  }
  assert.deepEqual([0, 0.42, 9.994, 123.4, 12345, 2.5e6].map(formatUsd), ["$0", "$0.42", "$9.99", "$123", "$12.3k", "$2.5M"]);
});

test("deriveDashboard ships tools, projects, providers, efficiency and weekdays through compaction", async () => {
  const { compactDashboard, deriveDashboard } = await import("../../mods/insights/analytics.js");
  const snapshot = {
    config: { sources: [{ id: "omp", label: "omp", adapter: "pi", enabled: true, roots: [] }] },
    rows: [row({ day: "2026-11-20" }), row({ day: "2026-11-21", harness: "crush", tokens: tokens(0, 0), messages: 3 })],
  };
  const compact = compactDashboard(deriveDashboard(snapshot, { today: "2026-11-27", period: "month", home: "/home/u" }));
  assert.ok(compact.harnessSeries.models.includes("omp"));
  assert.equal(compact.projects.entries[0].name, "app");
  assert.equal(compact.providers.entries[0].provider, "nanbuilders");
  assert.ok(compact.providers.totalCost > 0);
  assert.equal(compact.efficiency.weeks.length, 26);
  assert.equal(compact.weekdays.entries.length, 7);
});

test("buildSeries can sum any value, such as API dollars per provider", () => {
  const rows = [row({ provider: "anthropic" }), row({ provider: "anthropic", day: "2026-11-21" }), row({ provider: "nanbuilders" })];
  const series = buildSeries(rows, { key: (r) => r.provider, value: (r) => (r.provider === "anthropic" ? 1.5 : 0.25), endDay: "2026-11-27", weeks: 2 });
  assert.deepEqual(series.models, ["anthropic", "nanbuilders"]);
  assert.equal(series.windowTotal, 3.25);
});

test("sessionRanking: biggest sessions with project, tool label, model, span, calls, time and value", async () => {
  const { sessionRanking } = await import("../../mods/insights/analytics.js");
  const rows = [
    row({ session: "big", day: "2026-11-20", harness: "claude", model: "claude-opus-5-5", tokens: tokens(1_000_000, 0), messages: 3, activeMs: 1000, longestTaskMs: 900 }),
    row({ session: "big", day: "2026-11-22", harness: "claude", model: "claude-opus-5-5", tokens: tokens(1_000_000, 0), messages: 2, activeMs: 2000, longestTaskMs: 1500 }),
    row({ session: "small", harness: "omp", model: "mystery", project: "/home/u", tokens: tokens(10, 0) }),
    row({ session: "calls-only", harness: "crush", tokens: tokens(0, 0), messages: 40 }),
    row({ session: "big", harness: "omp", tokens: tokens(5, 0) }),
  ];
  const ranking = sessionRanking(rows, {
    home: "/home/u",
    sourceLabels: new Map([["claude", "Claude Code"]]),
    priceFor: (r) => (r.model === "claude-opus-5-5" ? { input: 4, output: 20 } : null),
  });
  assert.equal(ranking.totalSessions, 3, "call-only sessions are not ranked by tokens");
  assert.deepEqual(ranking.entries.map((e) => e.tokens), [2_000_000, 10, 5], "sorted by tokens");
  const find = (session, harness) => ranking.entries.find((e) => e.session === session && e.harness === harness);
  const big = find("big", "Claude Code");
  const other = find("big", "omp");
  const small = find("small", "omp");
  assert.deepEqual([big.session, big.harness, big.projectName, big.topModel], ["big", "Claude Code", "app", "claude-opus-5-5"]);
  assert.deepEqual([big.tokens, big.messages, big.activeMs, big.longestTaskMs], [2_000_000, 5, 3000, 1500]);
  assert.deepEqual([big.first, big.last, big.cost, big.unpriced], ["2026-11-20", "2026-11-22", 8, false]);
  assert.equal(other.tokens, 5, "the same session id in another tool is another session");
  assert.deepEqual([small.projectName, small.unpriced, small.cost], ["~", true, 0]);
});
