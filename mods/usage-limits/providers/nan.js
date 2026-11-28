import { MOD } from "../lib/mod.js";
import { makeWindow, okReport, errorReport, unavailableReport, toEpoch } from "../lib/report.js";

const SOURCE = "NaN";
const THOUSAND = 1000;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isAmount = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function readJson(text) {
  try {
    return JSON.parse(String(text ?? ""));
  } catch {
    return null;
  }
}

export function planName(allowance) {
  const amount = allowance >= THOUSAND ? `${Math.round(allowance / THOUSAND)}k` : String(allowance);
  return `${amount} credits`;
}

function creditsWindow(credits) {
  const start = toEpoch(credits.period_start);
  const resetsAt = toEpoch(credits.period_end);
  const durationSec = start != null && resetsAt != null && resetsAt > start ? resetsAt - start : null;
  const percent = Math.min(100, (credits.used / credits.allowance) * 100);
  return { ...makeWindow({ id: "credits", short: "cr", long: "Credits", percent, resetsAt, durationSec }), used: credits.used, allowance: credits.allowance };
}

export function parse(text, now) {
  const data = readJson(text);
  if (isObj(data?.error)) return errorReport(SOURCE, String(data.error.message ?? "No reply from NaN"), now);
  if (!isObj(data)) return errorReport(SOURCE, "No usage from NaN", now);
  const credits = data.credits;
  if (!isObj(credits) || !isAmount(credits.allowance) || credits.allowance === 0) return unavailableReport(SOURCE, "This NaN account is not billed in credits", now);
  if (!isAmount(credits.used)) return errorReport(SOURCE, "Incomplete usage from NaN", now);
  if (credits.frozen === true) return errorReport(SOURCE, "NaN credits are frozen", now);
  return okReport(SOURCE, now, [creditsWindow(credits)], planName(credits.allowance));
}

export default {
  id: "nan",
  name: "NaN",
  icon: `mods/${MOD}/icons/nan.png`,
  helper: "helpers/nan.sh",
  parse,
};
