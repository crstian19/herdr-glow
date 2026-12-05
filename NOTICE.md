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

`mods/usage-limits`, `tools/`, `test/quality/`, `test/usage-limits/`, `eslint.config.js`, `.jscpd.json` and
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
