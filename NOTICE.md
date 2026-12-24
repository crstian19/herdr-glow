# Notice

Herdr Glow includes or adapts the following third-party work.

## Crush (Charmbracelet, Inc.)

- Source: https://github.com/charmbracelet/crush
- License: Functional Source License 1.1, MIT Future License (FSL-1.1-MIT):
  https://github.com/charmbracelet/crush/blob/main/LICENSE.md
- Copyright 2025-2026 Charmbracelet, Inc.

What is adapted: in `mods/glow-agents/anim.js` and `mods/glow-pane/anim.js`, the thinking
animation's character set, its 20fps cell cycling, its 10 prerendered frames, and its ellipsis
frames and timing (from `internal/ui/anim`).

These parts remain under the FSL-1.1-MIT terms. This project is free, non-commercial and doesn't
substitute for Crush. No Charm trademark, product name or logo is used, other than to identify
Crush as the origin.

## Future (FIGlet font)

- By Sam Hocevar, as shipped with toilet and pyfiglet (`future.tlf`).
- License: WTFPL, Version 2: http://www.wtfpl.net/about/

`mods/glow/logo.png` is "herdr" rendered in this font.

## charmtone (Charmbracelet, Inc.)

- Source: https://github.com/charmbracelet/x/tree/main/exp/charmtone
- License: MIT
- Copyright (c) Charmbracelet, Inc.

The color values in `themes/herdr-glow.json` and in `mods/glow/logo.png` come from this
palette.

## Herdr

- Source: https://herdr.dev
- License: Apache License 2.0: http://www.apache.org/licenses/LICENSE-2.0

`mods/glow-agents` and `mods/glow-pane` are modified copies of Herdr's shipped `agents` and
`pane` mods (version 0.1.18). Changes:

- Their working, done and idle status indicators are replaced.
- The animation module `anim.js` is added.

`layouts/herdr-glow.json` is a modified copy of Herdr's shipped `main` layout. The SVG icons
in `mods/glow-pane` come unchanged from the shipped `pane` mod.

`mods/glow-tabs` is a modified copy of Herdr's shipped `tabs` mod (version 0.1.18): the tab
label moves to `label.js`, where a tab named after its agent follows the agent's live title and,
once the agent ends, the terminal's folder. Its window-button SVG icons come unchanged from the
shipped `tabs` mod.

`mods/glow-status` is derived from Herdr's shipped `workspace-status` mod: the same items and
palette hint, split into two roles that size their own layout blocks.

## herdr-usage-limits (Anton Nozikov)

- Source: https://github.com/nozikov/herdr-usage-limits
- License: MIT, Copyright (c) 2026 Anton Nozikov (full text in `docs/usage-limits/LICENSE`)

`mods/usage-limits`, `tools/quality/`, `test/quality/`, `test/usage-limits/`, `eslint.config.js`, `.jscpd.json` and
`package.json` come from it. Changes: the NaN credits provider (`providers/nan.js`,
`helpers/nan.sh`, `helpers/awk/omp-key.awk`, `icons/nan.png`), a shared `helpers/bearer-get.sh`,
glow cell bars (`lib/glow.js`), bar alignment, a NaN credit budget, session tooltips and
per-group hover panels. `icons/nan.png` is NaN's own mark, used to identify the service.

## coding-agent-toolkit / Insights (Gagan Devagiri)

- Source: https://github.com/GaganSD/coding-agent-toolkit (`herdr-insights/`)
- License: MIT, Copyright (c) 2026 Gagan Devagiri (full text in `docs/insights/LICENSE`)

`mods/insights` and `test/insights` come from it. Changes: the glow palette, omp and
Crush sources, the shared SQLite scanner, extra model logos, and the "Where it goes" charts and
API value table. Logos: Simple Icons (CC0) and, for Zhipu, Z.ai, Gemma and Xiaomi MiMo,
Lobe Icons (MIT, Copyright (c) 2023 LobeHub; notice kept in each file).

## Pokémon agents (Mathieu Croset) and Pokémon agents plus (Saif Harding)

- Sources: https://github.com/mathieucroset/herdr-pokemon-agents and
  https://github.com/SaifHarding/herdr-pokemon-agents-plus (v0.3.1)
- License: MIT, Copyright (c) 2026 mathieucroset, Copyright (c) 2026 SaifHarding (full text in
  `docs/pokemon-agents/LICENSE`; upstream changelog in `docs/pokemon-agents/CHANGELOG.md`)

`mods/pokemon-agents` (strip, sprites, picker, scenery, Poké Ball entrances, cries) and
`mods/glow-agents/pokemon.js` (the sidebar faces, from `pokemon-agents-list`) come from them.
Changes: name tags from `tag.js` (support/fix label, else a name given, else the agent's live
title), cries off by default and no copies of Herdr's sounds (Herdr's own play as usual), cries
fetched only while on, no downloads or probes during `herdr-app check`, the faces drawn in
`glow-agents` instead of a separate agents list, and every generation up to #1025 instead of the
first 151 (`pick.js`; names from PokeAPI's species data). The game is new here: levels, evolution,
the box, medals, eggs, balls, achievements and the PC (`progress.js`, `summary.js`, `game.js`, `dex.js`,
`balls.js`, `pc.js`).

`mods/pokemon-agents/species.js` is generated from PokeAPI's data tables
(https://github.com/PokeAPI/pokeapi, BSD-3-Clause, Copyright (c) 2013-2023 Paul Hallett and
PokéAPI contributors; full text in `docs/pokemon-agents/LICENSE-pokeapi.md`).

The mod downloads, never ships, the art and sounds (the screenshots in `docs/pokemon-agents/` show
some of the art): PMD SpriteCollab sprites and portraits
(CC BY-NC 4.0, by the PMDCollab artists), PokeAPI sprites (menu icons, front sprites, medals, egg, balls) and cries, Pokémon Showdown cries and menu icons,
VGMaps route maps, and Pokémon Essentials sound effects. Pokémon and related names are
trademarks of Nintendo, Creatures and GAME FREAK; this is an unofficial fan mod.
