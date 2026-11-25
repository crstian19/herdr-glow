# Herdr Glow

Herdr in the Charm palette: violet-black panels, soft white text and a pink-to-violet gradient.
The sidebar opens with "herdr" in ASCII art, set in the FIGlet font Future and filled with the
gradient. A one-line header with a heavy `━` rule runs across the work area. While an agent is
thinking, random characters cycle over the gradient in its agent row and pane header.

![Herdr Glow](preview.png)

## What you see

The theme `herdr-glow`: terminal background `#201F26`, text `#ECEBF0`, selection `#4D4C57`,
cursor `#FF60FF`. Accent `#6B50FF` (violet), solid `#FF60FF` (pink). Canvas `#18171D`. Chrome
`#201F26`. Surface, popover and input `#2D2C36`. Raised, hover and border `#3A3943`. Selected
`#4D4C57`. Muted `#BFBCC8`, dim `#858392`. Agent states: working `#E8FF27`, blocked `#FF985A`,
done `#00FFB2`, idle `#858392`, unknown `#605F6B`. The ANSI colors, 0 to 15: `#2D2C36 #FF577D
#12C78F #F5EF34 #6B50FF #FF60FF #00A4FF #BFBCC8 #4D4C57 #FF6DAA #00FFB2 #E8FE96 #7272FF #FF84FF
#4FBEFE #F7F6FB`. Every color comes from Charm's charmtone palette.

The layout is the shipped `main` layout with these changes. From left to right:

- **Sidebar** (268px, chrome background).
  - **Logo block** (112px, drags the window): "herdr" in the FIGlet font Future, 3 rows by 15
    columns:
    ```
    ╻ ╻┏━╸┏━┓╺┳┓┏━┓
    ┣━┫┣╸ ┣┳┛ ┃┃┣┳┛
    ╹ ╹┗━╸╹┗╸╺┻┛╹┗╸
    ```
    It is drawn in JetBrains Mono Medium and filled left to right with a gradient from `#FF60FF`
    to `#6B50FF`. It is shown at 204×90px, 16px from the left, centered vertically. Folded below
    220px, the block shows only an **H** in the gradient (20px mono, bold).
  - **Spaces** (shipped `spaces` mod), unchanged.
  - **Agents** (`glow-agents`). See below.
  - **Footer** (shipped `workspace-chrome` footer), unchanged.
- **Work column.**
  - **Header** (30px, chrome background, drags the window). It holds:
    - "HERDR" in 12px bold mono, each letter one step along the pink-to-violet gradient.
    - A heavy rule of `━` in the accent color, filling the rest of the width.
    - Then, in dim text separated by ` • `: the shown space's name, its branch, and
      "N agents".
    - "N need(s) you" in the blocked color when an agent is blocked.
  - **Tabs** (shipped `tabs` mod), unchanged.
  - **Panes**: cards with the `glow-pane` header.
  - **Files/Changes panel** and **status bar**, unchanged.

## How it behaves

The same for every agent row (`glow-agents`) and pane header (`glow-pane`):

- **working**: random characters from `0123456789abcdefABCDEF~!@#$£€%^&*()+=_`, each cell
  in its own step of a violet-to-pink gradient (`accent` to `solid`).
  - Each cell cycles through 10 prerendered characters, 50ms apart (20fps).
  - Each agent or pane is seeded by its address, so rows don't move in step.
  - Agent rows show 6 cells, followed by the elapsed time in mono. The folded rail shows 3.
  - Pane headers show 10 cells, then "Working" in the foreground color, then an ellipsis.
    The ellipsis cycles `.` `..` `...` and empty, 400ms each.
- **done**: a bold `✓` in the done color (`#00FFB2`).
- **idle**: a small `●` in the idle color (agent rows).
- **blocked**: the shipped "Needs you" badge.
- The "Working" section header in the agent list has the same ellipsis after it.

Everything else (clicks, pins, folding, sort menu, pane buttons on hover) is unchanged from the
shipped `agents` and `pane` mods.

## Built from

- `layouts/herdr-glow.json`: a copy of the shipped `main` layout (0.1.18), with these changes:
  - Root `"theme": "herdr-glow"` and `"preview": "layouts/herdr-glow.png"`.
  - The `brand` block becomes `{ "mod": "glow", "props": { "role": "logo" } }` at 112px.
  - A new first child of `work`: `glow-header`, 30px, `window_drag`, with
    `{ "mod": "glow", "props": { "role": "header" } }`.
  - The `agents` block uses `glow-agents`.
  - The pane header uses `glow-pane`.
- `themes/herdr-glow.json`: the palette above.
- `mods/glow`: one mod, two roles, read with `props().role`.
  - `logo.png` (360×159): the Future rendering above. To build it, place each glyph in its own
    cell: the font's advance width by its full ascent plus descent, at 40px. Then use the glyphs
    as an alpha mask over a horizontal gradient (Pillow). The mod shows it with
    `image("mods/glow/logo.png")`.
  - It uses `agents()` and `spaces()` for the header.
- `mods/glow-agents`: a clone of the shipped `agents` mod. `status()` returns the scramble for
  working, `✓` for done and `●` for idle. Working rows put the scramble before the duration.
- `mods/glow-pane`: a clone of the shipped `pane` mod. The working spinner becomes the
  scramble with a label and an ellipsis, and the done dot becomes `✓`.
- `anim.js` (in both clones): `ramp()` blends two colors in OKLab, `scramble(key, n, a, b)`
  draws the cells, and `ellipsis(color)` draws the ellipsis. They animate only with
  `.frames()`, never with a timer.

## Watch out

- The `ch` unit doesn't exist. Lengths are `px`, `rem` or `%`.
- The image function is `image()`, not `img()`.
- One `div` per box-drawing character leaves subpixel gaps between cells, and gpui-kit has no
  multi-color text run. That's why the wordmark is a PNG. Its colors are fixed and don't
  follow the theme. The header text does follow the theme (`solid` to `accent`).
- A new image can take several seconds to appear the first time it's shown, so a screenshot
  taken right after a reload can miss it.
- Read props with `props()` in `render`, not from `init`'s argument.
- Don't pass `null` to `font_family`. Use `.when(cond, d => d.font_family(...))`.
- The priority view passes `compact = true` to `status()`. The working scramble ignores it in
  rows, so it shows 6 cells there too.
- Launch the app from the desktop, not from inside an agent's shell. herdr-core inherits the
  launching environment, and agent variables leak into every terminal it starts.

## Done when

- `herdr-app check` passes for `mods/glow`, `mods/glow-agents` and `mods/glow-pane`.
- `layout.switch {name: "herdr-glow"}` shows the Future "herdr" logo and the HERDR header with
  its `━` rule, space, branch and agent count. `herdr-app status` reports no errors.
- A working agent shows cycling characters in its list row and its pane header. Two
  screenshots 300ms apart show different characters.
- A finished agent shows `✓`. Folding the sidebar shows the gradient H.
