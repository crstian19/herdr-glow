# Modules

Every folder in `mods/` is a module: it works alone, in any Herdr layout and with any theme. The
Herdr Glow layout is one preset that uses them all, not something they need.

## Use them

```sh
node bin/herdr-modules.mjs list
node bin/herdr-modules.mjs add mission-control automations
node bin/herdr-modules.mjs add mission-control --place status
node bin/herdr-modules.mjs status
node bin/herdr-modules.mjs remove automations
```

`add` copies the module, puts its block in the layout on screen and adds its keys. It never
replaces a key you already use, never edits a layout that Herdr ships (`--clone` makes a copy
first) and saves a copy of every file it changes. `--dry-run` only prints the plan.

## The contract

A module:

1. **Stands alone.** It imports only `herdr`, `gpui-kit`, `gpui-base` and files in its own folder.
   Code two modules need lives in `shared/` and is copied into each one by `tools/shared.mjs`.
2. **Takes its colours from `theme()`**, never from a fixed palette, and reads well in a light theme.
3. **Finds things by what they are, not by a block id.** To act on its own block it uses
   `props().block`. To find another one it searches `layout()` for the mod that block shows. When
   that is not in the layout, the button or command is left out or does nothing.
4. **Adapts to its place.** `props().part` says which form to draw, and it copes with the width and
   height it gets.
5. **Says what it does.** `module.json` lists the programs it runs, the files it reads and writes,
   and the hosts it calls.

## `module.json`

```json
{
  "title": "Mission control",
  "description": "Goal, needs, tasks and pull requests of the agent you are in.",
  "default": "side",
  "places": {
    "side": { "props": {}, "size": { "px": 300 }, "min": 220, "max": 520 },
    "status": { "props": { "part": "status" }, "size": { "px": 150 } },
    "popup": {}
  },
  "keys": { "ctrl-shift-g": { "side": "layout.toggle:{block}", "popup": "mod.open:mission-control" } },
  "needs": ["node"],
  "optional": [],
  "runs": ["node", "hc"],
  "reads": ["~/.claude/projects"],
  "writes": ["~/.local/state/pi-crstian/mission"],
  "network": []
}
```

| Field | Meaning |
|---|---|
| `default` | The place `add` uses without `--place`. |
| `places` | The forms it has. Each value goes into the layout block as it is, with `props.block` set to the block's id. |
| `keys` | A key and its action: one string for every place, or one per place. `{block}` is the block's id. |
| `needs`, `optional` | Programs on the `PATH`. A missing `needs` stops `add`; a missing `optional` is only reported. |
| `runs`, `reads`, `writes`, `network` | What it does on the machine. `list <module>` prints it before you install. |

The places:

| Place | Where the block goes |
|---|---|
| `side` | To the right of the panes. |
| `left` | At the bottom of the column that lists the agents, else a new column on the left. |
| `top` | A strip above the panes. |
| `bottom` | A strip under the panes. |
| `status` | In the thin row (20 to 40px) at the bottom of the window; a thin block there becomes a row. Without one, a new 28px row. |
| `tabs`, `agents`, `header`, `toast` | In place of the block that shows Herdr's own tab bar, agent list, pane header or notifications. `remove` puts Herdr's back. |
| `popup` | No block: a key or the command palette opens it. |

## How it installs

- A block is found by what it shows, never by its id: the panes are `"tab": "active"`, the tab bar
  is `tabs`, `terminals-bar` or a `*-tabs` mod, the agent list is `agents`, a `*-agents` mod or
  `props.part` "agents".
- When the panes are not in a row (`side`) or a column (`top`, `bottom`), a new one wraps them and
  takes their size. Removing the module takes the wrapper away again.
- A place that is already filled by the module (same `props`, `block` aside) is left alone.
- A key can be bound to one action or to one per place; a place without an action binds nothing.
- `remove` keeps a module's folder while any layout still shows it.
- A preset (`presets/<name>.json`) names a theme, a layout, its modules and the keys of the
  `layout:<name>` section. `add --preset` copies them and never replaces a layout or theme of
  yours. Running it again keeps a layout or theme that changed since, and says so.
- A file that was there before the first `add` is kept in `data/herdr-modules-originals/`, and
  `remove` brings it back. One that was identical to the module's is left where it is.
- The record of what was installed is `data/herdr-modules.json`. Copies of changed files go to
  `<home>-backups/<time>/`.
