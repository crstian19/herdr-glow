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
