> Upstream documentation, kept for reference. The copy in this repo adds the changes listed in the main README (glow look, NaN, omp, Crush and more); upstream screenshots show the original look.

# Insights

A native [Herdr](https://herdr.dev) dashboard for coding-agent token usage.
See which models you use, how usage changes over time, and your daily activity.
Reads local sessions from **Pi, omp, Codex, Claude Code, OpenCode, Antigravity, and Crush**.
Crush only records each session's last-turn context size, not cumulative usage, so
Crush adds model calls, sessions and active time with zero tokens instead of a guess.

<img width="1204" height="538" alt="Tokens history" src="preview-history.png" />

![Insights](preview.png)

## Install

Ask your agent:
```
Read https://github.com/GaganSD/coding-agent-toolkit/blob/main/herdr-insights/INSTALL.md and install Insights following it.
```

Or install from a checkout:

```sh
git clone https://github.com/GaganSD/coding-agent-toolkit.git
cd coding-agent-toolkit
npm run install:local --prefix herdr-insights
```

With Herdr running, the installer checks the `insights` mod and adds an
**Insights** button beside the native tabs; clicking it reuses the current
space's dashboard tab, opening one only when absent. It installs `mods/insights/`
and records ownership in `data/insights/`. Shipped files, tabs, keys, terminals,
and usage data are unchanged. See [INSTALL.md](INSTALL.md) for the layout and
click-state rules. Set `HERDR_APP_HOME` to use a different app home.

## Use

- Compare models and providers with period filters and up/down trends.
- **Where it goes:** tokens per tool over time (omp, Claude Code, Codex…), a project
  ranking with active time, calls and a 12-week sparkline, providers with an estimated
  **API value** (the same tokens at each vendor's public list price, checked 2026-11-27;
  models without an official price stay unpriced and are counted as such), and
  efficiency trends: cache hit rate, output per input, tokens per call and an average
  per weekday.
- **API value per week** stacked by provider, and the **biggest sessions** of the period
  (project, tool, model, days, active time, calls and API value) to spot runaway runs.
- Explore a stacked usage chart, daily heatmap, lifetime totals, and streaks.
- Open **Settings** to choose sources, edit paths, toggle cached tokens, or
  change the palette and refresh interval.
- Count usage on your other Herdr machines too. Pick **All machines**, **This
  computer**, or one machine to scope the whole dashboard. Turn a machine off
  under **Settings > Remote machines**.

### Codex fork accounting

For fork headers with canonical UUIDv7 thread IDs, Insights excludes replayed
usage until a turn ID has a strictly newer UUIDv7 millisecond. Equal-millisecond,
missing, malformed, or non-v7 turn IDs are ambiguous: child usage can be excluded,
with a bounded scan warning that remains visible even after a later boundary.
Non-v7 initial thread IDs retain the previous accounting behavior. A healthy
unfinished scan slice is not itself an ambiguous boundary; reaching EOF without
a boundary is diagnosed. Existing available Codex files are automatically
rescanned once for this parser update.

Current upstream Codex (`090be4df0724cdef5758e6a0934ba557af8b6bbe`) requires
per-response, turn, and thread usage together, and pairs legacy total and last
usage. Missing-cumulative/last-only records remain compatibility inputs, not an
established current native rollout format. Copied last-only observations use
response IDs or exact legacy record identities, never just equal amounts within
a turn. Mixed carriers lacking a reliable shared identity can be indistinguishable
from distinct responses: Insights retains a bounded diagnostic that accounting
may be inaccurate, preserves trustworthy copied cumulative baselines, and does
not subtract an unidentified last-only echo from them twice. Exact repeated
records are recognized; rewritten echoes without identity cannot be guaranteed.
Production ordering of these historical/imported shapes remains unverified.
Modern thread cumulative counters and legacy totals share the raw baseline;
turn-only counters are not treated as thread totals.

## Logos

Brand marks come from [Simple Icons](https://simpleicons.org) (CC0) and, for Zhipu
(GLM), Z.ai, Gemma and Xiaomi MiMo, from [Lobe Icons](https://github.com/lobehub/lobe-icons)
(MIT License, Copyright (c) 2023 LobeHub; the notice is kept in each file).

## Privacy

No network requests or uploads. The mod runs a local Node helper, reads session
files and OpenCode/Antigravity/Crush SQLite databases, and writes usage metadata to
`~/.config/herdr-app/data/insights/insights.json`. It does not store prompt or
response text or modify source transcripts.

For each other machine connected to Herdr, the mod uses Herdr's own connection
to install its collector under `~/.cache/herdr-insights/` on that machine and
run it there at low priority. Node.js 22.15+ must be on that machine's login
shell `PATH`. The collector groups usage by day in the dashboard's timezone.
After a timezone change, Insights collects again for the new timezone or uses
rows already saved for it.

Transcripts stay on the machine that collected them. Only usage rows come back:
token counts per day, session id, project folder, agent, provider and model,
never prompt or response text. They are saved under
`data/insights/machines/<timezone-key>/`. Two Herdr names for one host count
its usage twice, so turn one of them off.

## Development

One native mod, `mods/insights`, provides both views. A pane whose content is
`{mod: "insights", props: {mode: "toolbar"}}` renders only the button; any other
pane shows the dashboard. Toolbar mode starts no Node helper, scans, tasks,
timers, or editors. No layouts or key bindings ship; the button lives in a
personal layout clone composed by the installer, which wraps the native tabs
without modifying them (see [INSTALL.md](INSTALL.md)).

[RECIPE.md](RECIPE.md) is the self-contained rebuild brief required by Herdr.
Developer tests, fixtures, and release validation live outside this distribution;
see the repo's [development guide](../docs/herdr-insights-development.md). They are
not installation steps.
