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
  bottom of the window. It walks while the agent works, naps while it's idle and calls when it
  needs you, and the agents list shows its face. Your work trains it:
  - Finished turns give it levels and evolutions; closed agents leave theirs in a box for later ones.
  - Eggs, shinies, 27 kinds of ball, eight medals for each of the nine regions, and 38 achievements.
  - The **Pokémon PC** shows every Pokémon's data, the Pokédex and your stats, and lets you choose
    which generations you play with, and, if you want, one game shared by all your computers.

  [docs/pokemon-agents](docs/pokemon-agents/README.md) explains how it all works.

  ![Agents as Pokémon on the strip](docs/pokemon-agents/strip.png)

  ![The Pokémon PC](docs/pokemon-agents/pc.png)

- **Tab names** (`glow-tabs`): Herdr's tab bar, but a tab Herdr named after its agent
  ("Codex", "omp") shows the agent's live title while it runs and keeps its last title once it
  ends (also after a restart), instead of the agent's name. With no title seen, the terminal's
  folder. Names you give stay.
- **Tab strip** (also `glow-tabs`): the wheel scrolls it without switching tabs, and it stays where
  you leave it until you switch. When tabs don't fit, `‹ 3` and `8 ›` say how many are off each
  side; a click shows the next page. Hover a tab for its whole title and its key.
- **Go to an agent** (`glow-switcher`): a list of every open agent, the ones that need you first.
  Press 1-9, or type to filter.
- **[Keyboard shortcuts](#keyboard-shortcuts)** for all of it.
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
cp -R mods/glow mods/glow-agents mods/glow-pane mods/glow-status mods/glow-tabs mods/glow-switcher mods/glow-notify mods/usage-limits mods/insights "$H/mods/"
herdr-app do layout.switch '{"name":"herdr-glow"}'
```

For the shortcuts, copy the `layout:herdr-glow` section of [keys.json](keys.json) into your own
`$H/keys.json`.

Pokémon agents is optional. Copy `mods/pokemon-agents` to `$H/mods/` and add
`{ "mod": "pokemon-agents" }` where you want the strip in your layout, for example right above the
status row.

Never overwrite your own files on a name clash: rename first. To switch between layouts, press
`ctrl-shift-l`, or open Settings → Look. Your own layout stays as it is.

## Keyboard shortcuts

They only apply while this layout shows, and take none of Herdr's own keys.

| Keys | What they do |
|---|---|
| `Ctrl+Shift+A` | Go to an agent |
| `Alt+Shift+↓` | Next agent that needs you, then the finished ones |
| `Ctrl+Shift+R` | Start an agent (1-9 picks which) |
| `Alt+Shift+←` `→` | Move the tab |
| `Ctrl+Shift+S` | Files |
| `Ctrl+Shift+D` | Changes |
| `Ctrl+Shift+I` | Insights |
| `Ctrl+Shift+←` `↓` `↑` `→` | Resize the pane |
| `F1` | Every shortcut, with a filter |

While the layout shows, terminal programs don't get these keys: `F1` in htop or mc, for example.

If you use Pokémon agents, `"ctrl-shift-y": "layout.toggle:<its block id>"` shows and hides the strip.

## Uninstall

```sh
H=~/.config/herdr-app
rm -r "$H/layouts/herdr-glow.json" "$H/layouts/herdr-glow.png" "$H/themes/herdr-glow.json" \
      "$H/mods/glow" "$H/mods/glow-agents" "$H/mods/glow-pane" "$H/mods/glow-status" \
      "$H/mods/glow-tabs" "$H/mods/glow-switcher" "$H/mods/glow-notify" "$H/mods/usage-limits" "$H/mods/insights"
```

If you added Pokémon agents, take its block out of your layout and also remove
`$H/mods/pokemon-agents` and its downloads in `$H/data/pokemon-agents`.

## What it does on your machine

The glow mods (`glow`, `glow-agents`, `glow-pane`, `glow-status`) only draw: no network, no
programs, no files outside their folders. The animation is native (`.frames()`), with no timers.
`glow-status` resizes its own layout blocks with `layout.resize`. `glow-tabs` asks Herdr which
agents are installed (`knownAgents()`, as the + menu does) to tell agent-named tabs apart, and so
does `glow-switcher`.

The usage bar, Insights and Pokémon agents do more. Read [docs/usage-limits](docs/usage-limits/README.md),
[docs/insights](docs/insights/README.md) and [docs/pokemon-agents](docs/pokemon-agents/README.md)
before installing them:

- **usage-limits** runs your `claude` and `codex` CLIs and small `sh` helpers every few minutes,
  reads their sign-ins (`~/.claude`, `~/.codex`), OpenCode/Pi files and omp's
  `~/.omp/agent/models.yml` (for the NaN key), and calls the usage endpoints of OpenCode Go and
  NaN. Tokens only go in request headers; nothing is stored or sent elsewhere.
- **Insights** runs a local Node helper that reads agent session files and SQLite databases
  (Claude Code, Codex, Pi, omp, OpenCode, Antigravity, Crush) and writes usage counts to
  `~/.config/herdr-app/data/insights/`. No network. On other Herdr machines it installs a small
  collector under `~/.cache/herdr-insights/`; turn a machine off in its settings.
- **pokemon-agents** ships no art: it downloads it with `curl` the first time it's needed, and cuts
  it with ImageMagick. If the GitHub CLI is signed in, it asks GitHub every 30 minutes for your
  merged pull requests; you can turn that off. Your save stays on this machine, unless you
  share it between computers, in a file or through a CouchDB of yours. The full list is in
  [docs/pokemon-agents](docs/pokemon-agents/README.md#what-it-does-on-your-machine).

## Development

```sh
npm ci
npm test            # usage-limits tests + its quality gate, then the Insights and other mod tests
```

Every test lives under `test/`, one folder per subject:

- `test/usage-limits/`: the usage bar mod
- `test/insights/`: the Insights mod
- `test/pokemon-agents/`: the Pokémon agents name tags, the game's rules, the balls, the PC's numbers and the sync between computers
- `test/glow-agents/`: the Pokémon face each agent row shows
- `test/glow-tabs/`: the tab labels, the strip's scrolling and the next agent that needs you
- `test/glow-switcher/`: the order and filter of the agent list
- `test/keys/`: the shortcuts take none of Herdr's keys and name commands that exist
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
affiliated with or endorsed by them. The mod ships none of their art; it appears only in the
screenshots that show what the mod looks like.
[NOTICE.md](NOTICE.md) has the details.

The original work in this repo is MIT ([LICENSE](LICENSE)). Third-party parts keep their own
licenses.
