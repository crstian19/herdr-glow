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
- **Pokémon agents** (`pokemon-agents`, optional, not in the layout; based on Mathieu Croset's mod
  and Saif Harding's Pokémon agents plus): every agent is a pixel-art Pokémon in a strip at the
  bottom of the window. Working ones
  walk, idle ones stroll and nap, blocked ones call for you; a new agent's Pokémon arrives in a
  Poké Ball. Each one's tag reads like the tab bar: a `support`/`fix` label, a name you gave, else
  the agent's own title. Click one to go to its agent; right-click to pick which one it is (all
  1025 up to Generation IX that have a walking sprite; search by name, number or `gen 4`), the cries (off by default, or Let's Go / Showdown) and a route from the games behind the
  strip (off by default; Red/Blue to Emerald). With the strip in the
  layout, the agents list (`glow-agents`) shows each agent's Pokémon face: determined while it
  works, worried while it waits on you, happy when it's done.
  Each comes in its own ball, one of 27: a Master Ball for legendaries (and the odd lucky one), a
  Dusk Ball at night, others by type.
  Your work trains them: each turn an agent finishes is experience (a sub-agent's turns train its
  parent's Pokémon), so they level up and evolve at the games' levels, and how an agent works
  gives its Pokémon a personality. Close an agent and its Pokémon waits in the box, level and
  all, for a later one. **Pokémon PC** (the button on the strip, or the command palette) shows it
  all: every Pokémon's data and evolution line, the Pokédex by region, the eight medals of each of
  the nine regions (win all eight and a legendary joins you), eggs, 38 achievements and your
  stats. An egg comes with every 100 turns, 20 merged pull requests or 7-day streak (free
  weekends don't break it) and hatches after 30 turns into a species you haven't met. Its
  Settings choose which generations you play with.
- **Tab names** (`glow-tabs`): Herdr's tab bar, but a tab Herdr named after its agent
  ("Codex", "omp") shows the agent's live title while it runs and keeps its last title once it
  ends (also after a restart), instead of the agent's name. With no title seen, the terminal's
  folder. Names you give stay.
- **Desktop notifications** (`glow-notify`, the layout's `"toast"`): Herdr's notifications go
  to the system (`notify-send`) instead of a toast inside the window. The title is what the agent
  was doing (its pane name, else its live title, tab name or folder), not "Claude Code
  finished", which moves to the body. Click it to go to the agent. Needs `notify-send`
  (libnotify); off Linux or without it, notifications stay in the window.
- The spaces list and the Files and Changes panels are Herdr's own, unchanged.

## Install

Ask your agent inside Herdr:

> Add the layout from https://github.com/crstian19/herdr-glow. Read RECIPE.md first.

Or by hand, from the repo folder:

```sh
H=~/.config/herdr-app
cp layouts/herdr-glow.json layouts/herdr-glow.png "$H/layouts/"
cp themes/herdr-glow.json "$H/themes/"
cp -R mods/glow mods/glow-agents mods/glow-pane mods/glow-status mods/glow-tabs mods/glow-notify mods/usage-limits mods/insights "$H/mods/"
herdr-app do layout.switch '{"name":"herdr-glow"}'
```

Pokémon agents is optional. Copy `mods/pokemon-agents` to `$H/mods/` and add
`{ "mod": "pokemon-agents" }` where you want the strip in your layout, for example right above the
status row.

Never overwrite your own files on a name clash: rename first. To switch between layouts, press
`ctrl-shift-l`, or open Settings → Look. Your own layout stays as it is.

## Uninstall

```sh
H=~/.config/herdr-app
rm -r "$H/layouts/herdr-glow.json" "$H/layouts/herdr-glow.png" "$H/themes/herdr-glow.json" \
      "$H/mods/glow" "$H/mods/glow-agents" "$H/mods/glow-pane" "$H/mods/glow-status" \
      "$H/mods/glow-tabs" "$H/mods/glow-notify" "$H/mods/usage-limits" "$H/mods/insights"
```

## What it does on your machine

The glow mods (`glow`, `glow-agents`, `glow-pane`, `glow-status`) only draw: no network, no
programs, no files outside their folders. The animation is native (`.frames()`), with no timers.
`glow-status` resizes its own layout blocks with `layout.resize`. `glow-tabs` asks Herdr which
agents are installed (`knownAgents()`, as the + menu does) to tell agent-named tabs apart.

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

- **pokemon-agents** ships no art. On first use it runs `curl` to download sprite sheets and
  portraits from [PMDCollab's SpriteCollab](https://github.com/PMDCollab/SpriteCollab), menu
  icons, front sprites, medals, the egg and the balls from [PokeAPI](https://github.com/PokeAPI/sprites), route maps from
  [VGMaps](https://www.vgmaps.com) and the ball's sounds into
  `~/.config/herdr-app/data/pokemon-agents/`, and cuts them with ImageMagick (`magick`, or
  `convert` on version 6). Cries (PokeAPI or Pokémon Showdown) are fetched only once you turn them
  on, and need `ffmpeg` for the softer done chirp. Without ImageMagick it shows names only. With
  cries on you also hear Herdr's own alert sounds; point them at
  `mods/pokemon-agents/silent.mp3` in `settings.json` (`sounds.blocked`, `sounds.done`) to hear
  only the Pokémon. The game (levels, box, medals) is kept in Herdr's own shared state, on this
  machine. Every 30 minutes, if the GitHub CLI is installed and signed in, it runs
  `gh search prs --author=@me --merged` to count your merged pull requests since the game
  started; turn that off in the PC, under Settings.

## Development

```sh
npm ci
npm test            # usage-limits tests + its quality gate, then the Insights and other mod tests
```

Every test lives under `test/`, one folder per subject:

- `test/usage-limits/`: the usage bar mod
- `test/insights/`: the Insights mod
- `test/pokemon-agents/`: the Pokémon agents name tags, the game's rules and the PC's numbers
- `test/glow-agents/`: the Pokémon face each agent row shows
- `test/glow-tabs/`: the tab labels
- `test/glow-notify/`: the desktop notification text and its click waiter
- `test/quality/`: the quality gate, with its helpers in `tools/quality/`

`mods/` holds only what gets installed.

The quality gate (eslint, no comments, no copied code, shellcheck) covers `mods/usage-limits`
and the scripts in `tools/` only. Insights' installer and packaging checks are not included: here it is
installed with the rest of the layout.

`glow-agents`, `glow-pane` and `glow-tabs` are copies of Herdr's own `agents`, `pane` and `tabs`
mods (0.1.18). They don't receive Herdr's later updates to those mods.

## Credits and license

- The thinking animation is adapted from [Crush](https://github.com/charmbracelet/crush) by
  [Charm](https://charm.land) (FSL-1.1-MIT).
- The colors come from Charm's [charmtone](https://github.com/charmbracelet/x/tree/main/exp/charmtone)
  palette (MIT).
- The logo uses the FIGlet font Future by Sam Hocevar (WTFPL).
- The layout and the two cloned mods are based on Herdr's own (Apache-2.0).

This project isn't affiliated with or endorsed by Charm. Crush and Charm are their trademarks.
Pokémon and Pokémon names are trademarks of Nintendo, Creatures and Game Freak. This project isn't
affiliated with or endorsed by them, and it ships none of their art.
[NOTICE.md](NOTICE.md) has the details.

The original work in this repo is MIT ([LICENSE](LICENSE)). Third-party parts keep their own
licenses.
