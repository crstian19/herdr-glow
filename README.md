# Herdr Glow

A dark layout for the [Herdr](https://herdr.dev) desktop app in the Charm palette. It has an
ASCII-art logo, a one-line header, and a character scramble for agents that are thinking.

![Herdr Glow](preview.png)

## Features

- **Theme** `herdr-glow`: violet-black panels and a pink-to-violet gradient. Every color comes
  from Charm's charmtone palette. You can also use the theme with other layouts.
- **Logo**: "herdr" in ASCII art (the FIGlet font Future), in the gradient. When you fold the
  sidebar, it shrinks to a single H.
- **Header**: HERDR, a heavy `━` rule, then the space, branch, number of agents and "needs you"
  count.
- **Thinking agents**: random characters cycle over the gradient at 20fps, in the agent list
  and in each pane header, with "Working…" in the pane header. Done agents get a `✓`, idle ones
  a `●`.
- **Status row** (`glow-status`): Herdr's status split in two, so the usage bar sits right after
  the agent count and the palette hint stays at the far right. Each half sizes itself to its text.
- **Usage bar** (`usage-limits`, from [nozikov/herdr-usage-limits](https://github.com/nozikov/herdr-usage-limits)):
  Claude Code, Codex, Antigravity and OpenCode limits plus **NaN credits**
  (`api.nan.builders/v1/usage`, key from omp's `models.yml`), drawn as glow cells
  (violet-to-pink ramp, amber and red when tight), mono figures and `•` separators. Extra
  settings: bar alignment (left/right), your own NaN credit budget, tooltips on the session
  numbers, and a data panel centred over the provider you hover.
- **Insights** (`insights`, from [GaganSD/coding-agent-toolkit](https://github.com/GaganSD/coding-agent-toolkit)):
  a token-usage dashboard opened from an Insights button beside the tabs, with a glow palette,
  **omp** and **Crush** sources, more model logos, and "Where it goes": tools over time,
  projects, providers with an estimated API value, efficiency, weekly API value and the
  biggest sessions.
- The spaces list, tabs, and Files and Changes panels are Herdr's own, unchanged.

## Install

Ask your agent inside Herdr:

> Add the layout from https://github.com/crstian19/herdr-glow. Read RECIPE.md first.

Or by hand, from the repo folder:

```sh
H=~/.config/herdr-app
cp layouts/herdr-glow.json layouts/herdr-glow.png "$H/layouts/"
cp themes/herdr-glow.json "$H/themes/"
cp -R mods/glow mods/glow-agents mods/glow-pane mods/glow-status mods/usage-limits mods/insights "$H/mods/"
herdr-app do layout.switch '{"name":"herdr-glow"}'
```

Never overwrite your own files on a name clash: rename first. To switch between layouts, press
`ctrl-shift-l`, or open Settings → Look. Your own layout stays as it is.

## Uninstall

```sh
H=~/.config/herdr-app
rm -r "$H/layouts/herdr-glow.json" "$H/layouts/herdr-glow.png" "$H/themes/herdr-glow.json" \
      "$H/mods/glow" "$H/mods/glow-agents" "$H/mods/glow-pane" "$H/mods/glow-status" \
      "$H/mods/usage-limits" "$H/mods/insights"
```

## What it does on your machine

The glow mods (`glow`, `glow-agents`, `glow-pane`, `glow-status`) only draw: no network, no
programs, no files outside their folders. The animation is native (`.frames()`), with no timers.
`glow-status` resizes its own layout blocks with `layout.resize`.

The usage bar and Insights do more. Read [docs/usage-limits](docs/usage-limits/README.md) and
[docs/insights](docs/insights/README.md) before installing them:

- **usage-limits** runs your `claude` and `codex` CLIs and small `sh` helpers every few minutes,
  reads their sign-ins (`~/.claude`, `~/.codex`), OpenCode/Pi files and omp's
  `~/.omp/agent/models.yml` (for the NaN key), and calls the usage endpoints of OpenCode Go and
  NaN. Tokens only go in request headers; nothing is stored or sent elsewhere.
- **Insights** runs a local Node helper that reads agent session files and SQLite databases
  (Claude Code, Codex, Pi, omp, OpenCode, Antigravity, Crush) and writes usage counts to
  `~/.config/herdr-app/data/insights/`. No network. On other Herdr machines it installs a small
  collector under `~/.cache/herdr-insights/`; turn a machine off in its settings.

## Development

```sh
npm ci
npm test            # usage-limits tests + its quality gate, then the Insights tests
```

Every test lives under `test/`, one folder per subject:

- `test/usage-limits/`: the usage bar mod
- `test/insights/`: the Insights mod
- `test/quality/`: the quality gate, with its helpers in `tools/quality/`

`mods/` holds only what gets installed.

The quality gate (eslint, no comments, no copied code, shellcheck) covers `mods/usage-limits`
and its tooling only. Insights' installer and packaging checks are not included: here it is
installed with the rest of the layout.

`glow-agents` and `glow-pane` are copies of Herdr's own `agents` and `pane` mods (0.1.18). They
don't receive Herdr's later updates to those mods.

## Credits and license

- The thinking animation is adapted from [Crush](https://github.com/charmbracelet/crush) by
  [Charm](https://charm.land) (FSL-1.1-MIT).
- The colors come from Charm's [charmtone](https://github.com/charmbracelet/x/tree/main/exp/charmtone)
  palette (MIT).
- The logo uses the FIGlet font Future by Sam Hocevar (WTFPL).
- The layout and the two cloned mods are based on Herdr's own (Apache-2.0).

This project isn't affiliated with or endorsed by Charm. Crush and Charm are their trademarks.
[NOTICE.md](NOTICE.md) has the details.

The original work in this repo is MIT ([LICENSE](LICENSE)). Third-party parts keep their own
licenses.
