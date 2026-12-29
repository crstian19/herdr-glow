# Herdr Glow

Herdr in the Charm palette: violet-black panels, soft white text and a pink-to-violet gradient.
The sidebar opens with "herdr" in ASCII art, set in the FIGlet font Future and filled with the
gradient. A one-line header with a heavy `━` rule runs across the work area. While an agent is
thinking, random characters cycle over the gradient in its agent row and pane header.

![Herdr Glow](preview.png)

## Install

Pick modules with `node bin/herdr-modules.mjs add <module...>`, or the whole layout with
`node bin/herdr-modules.mjs add --preset herdr-glow`. See [docs/modules.md](docs/modules.md). Don't
copy the folders by hand: the tool keeps the person's keys and layouts, and can undo what it did.
The rest of this file is for building the layout from scratch.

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
  - **Tabs** (`glow-tabs`) in a row with a 104px **Insights** button before them
    (`insights` with `props.mode: "toolbar"`), which opens the Insights dashboard tab.
  - **Panes**: cards with the `glow-pane` header.
  - **Files/Changes panel**, unchanged.
  - **Status row** (28px, not resizable), left to right: `glow-status` role `items`
    (machine, branch, "N agents", "N need(s) you"), then `usage-limits` (weight 1,
    `props.position: "left"`: it starts with a dim `•` and no left padding, so it reads as the
    next item), then `glow-status` role `hint` (palette key) at the far right. Each
    `glow-status` copy measures its content and calls `layout.resize {id: props.block, px}`
    with the width divided by the window zoom, plus 28px padding.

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
  - The tab bar uses `glow-tabs`.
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

- `mods/glow-tabs`: a clone of the shipped `tabs` mod. `label.js` decides each tab's text: a
  name the person gave stays; a tab Herdr named after an agent (matched, without case, against
  the names and keys from `knownAgents()`, the + menu's cache in shared `new-menu.agents` and the
  running agents) shows the agent's live title while it runs. A pane whose agent was killed
  keeps the agent's program in `panes()`; when `terminals()` (herdr-core) gives that terminal a
  non-agent program, it counts as ended. Once the agent ends, the tab shows its last telling
  title over a shell or the dead agent (another program shows itself), else the last part of
  the lead terminal's folder, else its program; an unnamed tab shows the last title too. The
  lead is a live agent, else any agent, else the first pane. `remember()` keeps those titles
  for every tab in every space in localStorage `titles`: saved at most every 2 s and never
  during `herdr-app check`; tabs missing from `spaces()` are kept, the oldest go past 300.
  The strip scrolls natively (`overflow_x_scroll`; a plain wheel moves it sideways). `follow` says
  whether size changes bring the active tab back into view: a wheel or a page click turns it off,
  a tab switch turns it on, so titles changing under it never pull the strip back. `strip.js`
  counts the tabs off each side from their measured widths and `ScrollHandle`. Its commands:
  `glow-tabs.files`, `.changes`, `.new` and `.next-waiting` (`waiting.js`).
- `mods/glow-switcher`: a popup over `agents()`, opened with `mod.open:glow-switcher`. `list.js`
  orders and filters; `label.js` is the same file as in `glow-tabs`, since a mod can't import
  another's.
- `keys.json`: the preset's shortcuts, in a `layout:herdr-glow` section. Each mod's `module.json`
  holds its own. `presets/herdr-glow.json` lists the theme, layout and mods.
- `mods/glow-notify`: the layout root's `"toast"`. On Linux it draws nothing: it sends each
  notification to the desktop with `notify-send --app-name=Herdr` and closes its overlay. Off
  Linux, or when notify-send can't start or exits non-zero, it draws a plain in-window toast
  instead (click runs the action), so no notification is lost. `notice.js` picks the agent (the
  action's `terminal`; only without one, the last-changed agent whose program name starts the
  title; a named terminal that is gone keeps Herdr's text) and titles the notification with its pane name, live title (status glyph dropped), tab
  name or folder; Herdr's own title and the space name become the body. With an action, a
  detached `sh` waits on `notify-send --wait --action=default=Open` and runs
  `herdr-app do <action> <args>` on click; a notify-send without `--action` (libnotify < 0.7.10)
  shows it without the click. `info` uses normal urgency, so GNOME still shows a banner.
- `mods/glow-status`: the shipped `workspace-status`, split by `props.role` (`items` or
  `hint`) with `props.block` naming its own layout node.
- `mods/usage-limits` and `mods/insights`: see their briefs in
  [docs/usage-limits/RECIPE.md](docs/usage-limits/RECIPE.md) and
  [docs/insights/RECIPE.md](docs/insights/RECIPE.md); the changes in this repo are listed in
  README.md and NOTICE.md.
- `mods/pokemon-agents` (optional, not in the layout): a bottom strip with one Pokémon per agent
  from `agents()`, art downloaded on first use (see
  [docs/pokemon-agents](docs/pokemon-agents/README.md), which also explains the game). It is Pokémon agents plus v0.3.1
  (scenery, Poké Ball entrances, cries) with local changes. `tag.js` builds each name tag: the
  terminal's `support` or `fix` label, else what Herdr's `tabs` mod would show (a pane name, else a
  tab name someone gave that isn't the program's name, else the agent's live title without its
  status glyph, else the space name). Cries are off unless shared `pokemon-agents.cries-off` is
  `false` (picking Let's Go or Showdown in the picker sets it); while off, nothing plays for a
  blocked or done agent (Herdr's own sounds do) and no cries are downloaded. The scenery is off
  unless shared `pokemon-agents.scene` is `shuffle` or a game id. A Poké Ball opens after at most
  15 s even when its sprite can't come (failed download, no ImageMagick), and a ball whose agent
  went away stops its wobble timer. Agents idle since Herdr started (no `changed_at`) sleep.
  The `scale` prop of the earlier strip is gone. `init()` starts no downloads, probes or timers
  under `herdr-app check`.
- The Pokémon game, in the same mod. `progress.js` holds every rule and `summary.js` every number
  the PC shows, both pure and tested; `game.js` reads and writes the save (shared
  `pokemon-agents.save`); `pc.js` draws the PC (1080x720 dialog); `balls.js`
  works out which ball each Pokémon comes in (nothing saved: it follows from how it was met);
  `dex.js` and the generated `species.js` hold types, evolutions, regions and medals. To rebuild `species.js`, download
  `pokemon_species.csv`, `pokemon_evolution.csv` and `pokemon_types.csv` from PokeAPI's
  `data/v2/csv` and run `node tools/pokedex/build.mjs <folder> mods/pokemon-agents/species.js`.
  Experience is the core's own `turn` counter per terminal, so turns finished while the app was
  closed still count and none counts twice. A Pokémon goes to the box a minute after its agent
  goes. Commands: `pokemon-agents.pc`, `.pc-dex`, `.pc-medals`, `.pc-goals`, `.pc-stats`,
  `.pc-settings`. A shiny's `shiny: true` is in the save too: it picks the shiny sheets, the burst
  of stars and the ★ on the tag. The generations turned off live in the save (`off`): they stop new arrivals, box
  picks, eggs and evolutions, never what's already earned.
- `mods/glow-agents/pokemon.js`: with the strip running, each agent row shows its Pokémon in
  place of the program icon: a 32px rounded PMDCollab portrait (row 38px tall) whose face follows
  the status (Determined working, Worried blocked, Happy done, else Normal; Normal or the first
  face it has when missing), else the 22x16 menu icon. It reads the strip's shared state
  (`pokemon-agents` panes, `pokemon-agents.portraits`, `pokemon-agents.icons`), only while the
  active layout has a `pokemon-agents` block (that state outlives the strip); sub-agents and
  agents without a Pokémon keep the program icon.

## Watch out

- `on_size_change` sizes include the window zoom; layout `px` do not. Divide before
  `layout.resize`, or the status half grows by the zoom factor and leaves a gap.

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

- `herdr-app check` passes for `mods/glow`, `mods/glow-agents`, `mods/glow-pane`,
  `mods/glow-status`, `mods/glow-tabs`, `mods/glow-notify`, `mods/usage-limits`, `mods/insights` and
  `mods/pokemon-agents`;
  `npm test` passes.
- The status row reads "This computer · N agents • ctx … • Claude … • NaN …" with the
  palette hint at the far right, and the gap after "agents" matches the gaps between groups.
- `layout.switch {name: "herdr-glow"}` shows the Future "herdr" logo and the HERDR header with
  its `━` rule, space, branch and agent count. `herdr-app status` reports no errors.
- A working agent shows cycling characters in its list row and its pane header. Two
  screenshots 300ms apart show different characters.
- A finished agent shows `✓`. Folding the sidebar shows the gradient H.
