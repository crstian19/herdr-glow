import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nan, { planName } from "../../mods/usage-limits/providers/nan.js";
import { PROVIDERS } from "../../mods/usage-limits/providers/index.js";
import { MOD, NOW, read } from "./_util.js";
import { run } from "./_helpers.js";

const PERIOD_START = "2026-11-17T08:04:11Z";
const PERIOD_END = "2026-12-17T08:04:11Z";
const KEY = "sk-test.key_1";

const credits = (over = {}) => ({
  period_start: PERIOD_START, period_end: PERIOD_END, allowance: 20000, used: 1637.6,
  remaining: 18362.4, pack_credits: 0, pack_expires_at: null, frozen: false, ...over,
});
const reply = (over) => JSON.stringify({ object: "usage.report", credits: credits(over) });
const epoch = (iso) => Math.floor(Date.parse(iso) / 1000);

test("descriptor: NaN comes last, with its own icon and helper", () => {
  assert.deepEqual(
    { id: nan.id, name: nan.name, icon: nan.icon, kind: nan.kind, helper: nan.helper },
    { id: "nan", name: "NaN", icon: "mods/usage-limits/icons/nan.png", kind: undefined, helper: "helpers/nan.sh" },
  );
  assert.equal(PROVIDERS.at(-1), nan);
  assert.ok(readFileSync(join(MOD, "icons", "nan.png")).length > 0);
});

test("the credit allowance becomes one window that resets at the end of the billing period", () => {
  const r = nan.parse(reply(), NOW);
  assert.equal(r.status, "ok");
  assert.equal(r.source, "NaN");
  assert.equal(r.plan, "20k credits");
  assert.deepEqual(r.windows, [{
    id: "credits", short: "cr", long: "Credits", percent: 8,
    resetsAt: epoch(PERIOD_END), durationSec: epoch(PERIOD_END) - epoch(PERIOD_START),
    used: 1637.6, allowance: 20000,
  }]);
});

test("the percent is the share of the allowance used, capped at 100 when packs pay past it", () => {
  assert.equal(nan.parse(reply({ used: 0 }), NOW).windows[0].percent, 0);
  assert.equal(nan.parse(reply({ used: 15000 }), NOW).windows[0].percent, 75);
  assert.equal(nan.parse(reply({ used: 26000, pack_credits: 6000 }), NOW).windows[0].percent, 100);
});

test("a period without dates keeps the percent and drops the reset and pace", () => {
  const w = nan.parse(reply({ period_start: null, period_end: null }), NOW).windows[0];
  assert.deepEqual([w.percent, w.resetsAt, w.durationSec], [8, null, null]);
});

test("plan names round thousands", () => {
  assert.deepEqual([planName(20000), planName(2500), planName(500)], ["20k credits", "3k credits", "500 credits"]);
});

test("an account without credits is unavailable, not a 0% reading", () => {
  for (const text of [JSON.stringify({ object: "usage.report" }), reply({ allowance: 0 }), JSON.stringify({ credits: null })]) {
    const r = nan.parse(text, NOW);
    assert.equal(r.status, "unavailable", text);
    assert.deepEqual(r.windows, []);
  }
});

test("a helper error, a bad reply, a bad amount or frozen credits → error report", () => {
  assert.equal(nan.parse(JSON.stringify({ error: { message: "NaN rejected the key" } }), NOW).message, "NaN rejected the key");
  assert.equal(nan.parse(reply({ frozen: true }), NOW).message, "NaN credits are frozen");
  assert.equal(nan.parse(reply({ used: "12" }), NOW).message, "Incomplete usage from NaN");
  for (const text of ["not json", "", "[]", "null"]) {
    const r = nan.parse(text, NOW);
    assert.equal(r.status, "error", text);
    assert.deepEqual(r.windows, []);
  }
});

test("the fixture the helper prints parses", () => {
  const r = nan.parse(read("nan-usage.json"), NOW);
  assert.equal(r.status, "ok");
  assert.deepEqual(r.windows.map((w) => w.percent), [8]);
});

const OMP_MODELS = `providers:
  ollama:
    baseUrl: http://localhost:11434/v1
    apiKey: wrong-one
  nanbuilders:
    apiKey: "${KEY}"
    baseUrl: https://api.nan.builders/v1/
    api: openai-completions
    models:
      - id: deepseek-v4-flash
  later:
    baseUrl: https://example.com/v1
    apiKey: also-wrong
`;

function sandbox({ models = OMP_MODELS, code = 200, body = read("nan-usage.json") } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ul-nan-"));
  const modelsPath = join(dir, "models.yml");
  if (models != null) writeFileSync(modelsPath, models);
  const curl = join(dir, "curl");
  writeFileSync(curl, `#!/bin/sh\ncat > "${dir}/config"\nprintf '%s\\n%s' '${body}' '${code}'\n`);
  chmodSync(curl, 0o755);
  const env = { PATH: `${dir}:${process.env.PATH}`, HERDR_USAGE_NAN_MODELS: modelsPath, HERDR_USAGE_NAN_KEY: "" };
  return { env, config: () => readFileSync(join(dir, "config"), "utf8") };
}

test("nan helper: reads the key of the omp provider whose baseUrl is NaN's and prints the reply", () => {
  const s = sandbox();
  const r = run("nan.sh", s.env);
  assert.equal(r.status, 0);
  assert.equal(nan.parse(r.stdout, NOW).status, "ok");
  assert.match(s.config(), new RegExp(`Authorization: Bearer ${KEY.replace(".", "\\.")}"`));
});

test("nan helper: HERDR_USAGE_NAN_KEY wins over omp's models.yml", () => {
  const s = sandbox();
  run("nan.sh", { ...s.env, HERDR_USAGE_NAN_KEY: "sk-from-env" });
  assert.match(s.config(), /Bearer sk-from-env"/);
});

test("nan helper: no key, no NaN provider or an odd key → exit 127, NaN stays off the bar", () => {
  const noNan = "providers:\n  ollama:\n    baseUrl: http://localhost:11434/v1\n    apiKey: local\n";
  const odd = OMP_MODELS.replace(KEY, "sk-bad key\\\"");
  for (const models of [null, noNan, odd]) {
    const r = run("nan.sh", sandbox({ models }).env);
    assert.deepEqual([r.status, r.stdout], [127, ""], String(models));
  }
});

test("nan helper: HTTP failures become messages the panel can show", () => {
  const cases = [[401, "NaN rejected the key"], [403, "This NaN key cannot read usage"], [429, "NaN is rate limiting usage reads"], [502, "NaN answered HTTP 502"]];
  for (const [code, message] of cases) {
    const r = run("nan.sh", sandbox({ code, body: "{}" }).env);
    assert.equal(r.status, 0);
    assert.equal(nan.parse(r.stdout, NOW).message, message, String(code));
  }
});

test("nan helper: curl failing → exit 1", () => {
  const s = sandbox();
  const r = spawnSync("sh", [join(MOD, "helpers", "nan.sh")], { env: { ...process.env, ...s.env, PATH: "/usr/bin:/bin", HERDR_USAGE_NAN_URL: "http://127.0.0.1:9/" }, encoding: "utf8", timeout: 30000 });
  assert.deepEqual([r.status, r.stdout], [1, ""]);
});

test("opencode go helper: still sends its key and org header through the shared bearer-get", () => {
  const s = sandbox({ body: read("opencode-go-usage.json") });
  const r = run("opencode-go.sh", { ...s.env, HERDR_USAGE_OPENCODE_GO_KEY: "oc-key", HERDR_USAGE_OPENCODE_GO_ORG: "org_1" });
  assert.equal(r.status, 0);
  assert.match(s.config(), /Bearer oc-key"/);
  assert.match(s.config(), /header = "x-opencode-org-id: org_1"/);
  assert.match(r.stdout, /"usage"/);
});

test("opencode go helper: no org → no org header", () => {
  const s = sandbox({ body: "{}" });
  run("opencode-go.sh", { ...s.env, HERDR_USAGE_OPENCODE_GO_KEY: "oc-key", HERDR_USAGE_OPENCODE_GO_ORG: "" });
  assert.doesNotMatch(s.config(), /x-opencode-org-id/);
});
