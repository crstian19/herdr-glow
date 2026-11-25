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
- The spaces list, tabs, Files and Changes panels and status bar are Herdr's own, unchanged.

## Install

Ask your agent inside Herdr:

> Add the layout from https://github.com/crstian19/herdr-glow. Read RECIPE.md first.

Or by hand, from the repo folder:

```sh
H=~/.config/herdr-app
cp layouts/herdr-glow.json layouts/herdr-glow.png "$H/layouts/"
cp themes/herdr-glow.json "$H/themes/"
cp -R mods/glow mods/glow-agents mods/glow-pane "$H/mods/"
herdr-app do layout.switch '{"name":"herdr-glow"}'
```

Never overwrite your own files on a name clash: rename first. To switch between layouts, press
`ctrl-shift-l`, or open Settings → Look. Your own layout stays as it is.

## Uninstall

```sh
H=~/.config/herdr-app
rm -r "$H/layouts/herdr-glow.json" "$H/layouts/herdr-glow.png" "$H/themes/herdr-glow.json" \
      "$H/mods/glow" "$H/mods/glow-agents" "$H/mods/glow-pane"
```

## What it does on your machine

The layout only draws:

- It makes no network requests.
- It runs no programs.
- It reads and writes no files outside its own folders.
- The animation is native (`.frames()`), with no timers, so it costs no more than the stock
  spinner.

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
