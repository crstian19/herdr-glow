> Upstream documentation, kept for reference. The copy in this repo adds the changes listed in the main README (glow look, NaN, omp, Crush and more); upstream screenshots show the original look.

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/hero.png" width="100%" alt="Always on the bar, everything on hover: the status bar with Claude Code, Codex and Antigravity limits, and above it the hover panel with the session, Claude's limits in full, and Codex, Antigravity and OpenCode Go folded to one line each">
</p>

<h1 align="center">Usage limits for Herdr</h1>

<p align="center"><strong>Know how much Claude Code and Codex you have left, and what OpenCode and Pi have spent, without leaving your agents.</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8E929A?style=flat-square&labelColor=1F1F22" alt="MIT license"></a>
  <a href="https://herdr.dev/mods"><img src="https://img.shields.io/badge/herdr-mod-D97757?style=flat-square&labelColor=1F1F22" alt="Herdr mod"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux-8E929A?style=flat-square&labelColor=1F1F22" alt="macOS and Linux">
  <a href="https://github.com/nozikov/herdr-usage-limits/actions/workflows/macos.yml"><img src="https://img.shields.io/github/actions/workflow/status/nozikov/herdr-usage-limits/macos.yml?branch=main&event=push&label=macOS&style=flat-square&labelColor=1F1F22" alt="Tests and quality checks on macOS"></a>
  <a href="https://github.com/nozikov/herdr-usage-limits/actions/workflows/linux.yml"><img src="https://img.shields.io/github/actions/workflow/status/nozikov/herdr-usage-limits/linux.yml?branch=main&event=push&label=Linux&style=flat-square&labelColor=1F1F22" alt="Tests and quality checks on Linux"></a>
  <img src="https://img.shields.io/badge/uses-no%20model%20time-7FB77E?style=flat-square&labelColor=1F1F22" alt="Uses no model time">
</p>

<p align="center">
  <a href="#install">Install</a> · <a href="#read-the-bar">Read it</a> · <a href="#hover-for-everything">Hover</a> · <a href="#choose-what-the-bar-shows">Settings</a> · <a href="#what-it-runs">What it runs</a> · <a href="RECIPE.md">Recipe</a>
</p>

<br>

See how much Claude Code and Codex you have left, right in Herdr's status bar:

- **Your limits:** 5-hour, weekly and per-model, each with a bar and a percent.
- **Everything on hover:** rest the pointer on the limits for the full picture.
- **Your current session:** how full the context is, how many messages you've sent, how many times it was compacted.
- **OpenCode and Pi:** the tokens they used today and over the last 7 days. They have no limits to show.
- **OpenCode Go:** your 5-hour, weekly and monthly allowance, with a bar and a percent each.
- **Antigravity:** Gemini's 5-hour and weekly limits, asked from your `agy` CLI.
- **Several Claude accounts:** each with its own limits, and a dot on the one your session runs on.

OpenCode session statistics support both legacy and current SQLite storage automatically.
Both appear as the same **OpenCode** block, with the same settings and counters; there is
no version selector. Schema adapters handle message and compaction differences internally.

It asks your own `claude` and `codex` CLIs, asks OpenCode's usage endpoint for Go, reads
OpenCode's local database and Pi's session files, so there is no model usage to pay for.
The only key it touches is the OpenCode Go key OpenCode or Pi already stores.

## Read the bar

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/states.gif" width="100%" alt="The status bar moving from green, through amber, to red as the limits fill up">
</p>

- **The bar** is how much of the limit you've used.
- **The tick** is how much of the time has passed. Bar past the tick? You're using it up too fast.

<div align="center">

| 🟢 Under 70% | 🟡 70–89% | 🔴 90% and up |
|:---:|:---:|:---:|
| `41%` | `74% · 2d 10h` | `92% · 38m` |

</div>

From amber on, you also see the time left until the limit resets.

## Hover for everything

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/card.png" width="440" alt="The hover panel: an OpenCode session with its model, context, calls and compactions, then Claude, Codex and Antigravity with their plan, last update and one line per limit with a bar, percent and time to reset, OpenCode with its tokens today and over 7 days, OpenCode Go with its 5-hour, weekly and monthly limits, and Pi, with refresh and settings buttons">
</p>

Rest the pointer on the limits. The panel shows every limit and when it resets. Rest it on a
limit to see what its tick means in numbers. ↻ refreshes, ⚙ opens the settings.

Click a provider's name to fold it to one line: its tightest limit, with the bar, percent
and time to reset. Click again to open it. Everything starts open, and a fold is
remembered. An arrow beside the name shows while the pointer is on it, and always on a
folded line or when the panel holds three providers or more.

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/fold.png" width="440" alt="The same panel with Claude, Codex, Antigravity and OpenCode Go folded: each on one line with its tightest limit, then OpenCode and Pi">
</p>

OpenCode and Pi get one line each: `Tokens today / 7d`, with both numbers. They don't
fold. One you haven't used in 7 days isn't shown.

**OpenCode Go** is a separate block: its rolling 5-hour window, the weekly window that
resets Monday 00:00 UTC, and the monthly allowance, each with the percent OpenCode
reports. When no key is found in OpenCode's or Pi's `auth.json`, or the key's workspace
doesn't subscribe to Go, the block is left out rather than guessed at.

Codex's session block includes context, calls and compactions. Embedded Codex and older
child app-servers are detected automatically. If Codex uses a shared daemon, choose the
conversation open in your terminal from **Choose Codex session** in the hover panel.
Service subagents are excluded from detection; they do not make their parent's session
ambiguous. The conversation list stays collapsed until you click the selection button.
The choice expires when that terminal's Codex process restarts; **Change Codex session**
lets you update it after `/new` or a switch to another conversation. A confirmed manual
choice in Patchbay Chat is also recognised, unless you chose a session in this mod.
Process-bound Patchbay choices survive interface reloads and are revalidated against
Codex's OS process start time, so an idle conversation keeps its statistics.
After compaction, context is hidden until Codex records fresh token usage.

The block at the top is the session in the terminal you're focused on, and it changes
when you switch terminals:

- **Context:** how much of it is filled. Codex shows a percent. Claude Code, OpenCode and Pi show tokens, because their session records don't say how big the window is.
- **Calls:** how many messages you've sent.
- **Compactions:** how many times the conversation was compacted. Claude Code and OpenCode, for now.

For OpenCode and Pi the second line also names the agent and the model: `Pi · demo-model · 2 calls`.

## Choose what the bar shows

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/settings.png" width="440" alt="The settings side of the panel: a back arrow, Bar and Panel column headings, for each provider a Bar checkbox on the left and a Panel checkbox on the right, a Bar checkbox per limit, Antigravity's two others limits off the bar, OpenCode and Pi off the bar and in the panel, Always show time to reset, Show bars, and This session with its Panel checkbox and Bar checkboxes for context, calls and compactions">
</p>

Click ⚙ in the panel. Each provider has two boxes: the left one, under **Bar**, is about
the bar; the right one, under **Panel**, is about the panel. They are separate, and by
default the panel still shows everything. "This session" has a Panel box too. A provider
on neither the bar nor the panel isn't asked, and the session isn't read while its block
is out of the panel and none of its numbers is on the bar. Every choice, and every fold, is
remembered across restarts.

- **Claude, Codex and their limits** are on by default. Untick what you don't watch.
- **OpenCode Go** is on by default when a key is found: rolling 5-hour, weekly and monthly, each from OpenCode's own usage endpoint.
- **Antigravity** is on by default when `agy` is installed: Gemini's 5-hour and weekly. Its `others` limits are in the panel and off the bar until you tick them.
- **OpenCode and Pi** put today's tokens on the bar: `today 240k`. They're off the bar by default, unless no provider with limits has any numbers; then they're on.
- **Always show time to reset** adds the time to every limit, green ones too.
- **Show bars** keeps a bar beside each limit. Untick it for numbers only.
- **This session** puts the numbers on the bar: `ctx` for context, then calls and compactions, each with its icon.

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/reset-time.png" width="100%" alt="Two status bars: by default only amber and red limits show their time to reset; with the option ticked, every limit does">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/session-bar.png" width="100%" alt="The status bar with context, calls and compactions on its left: ctx 182k, 32 calls, 2 compactions, then the limits">
</p>

## It doesn't guess

- **A failing provider says so.** Offline or signed out, it shows a dim `!` and keeps its last good reading, dimmed, with its age.
- **Old numbers look old.** Anything over 15 minutes old is dimmed.
- **A passed reset shows `—`** until the next reading, never a made-up 0%.
- **Codex's session log is only a fallback.** It's marked as a past reading, never as live.
- **Codex sessions are identified explicitly.** An open rollout or writer-lock identifies
  an embedded session. Multiple open rollouts are ambiguous; the mod offers a choice,
  rather than following whichever conversation wrote last. Shared-daemon sessions also
  require a choice. The folder only filters the list; it never selects a conversation.
- **No session rather than the wrong one.** OpenCode and Pi don't say which session a terminal shows, so the mod ties them by folder and start time, and shows nothing when that isn't certain. With one copy of the agent in the folder, `/new` takes the block away. OpenCode's then stays away until you restart it, as it does after another OpenCode wrote in that folder. Pi's is away whenever another session in the folder was written after the one this Pi started with: after another Pi that has since quit wrote in that folder (it comes back at this Pi's next reply), and after `/new` (until Pi is restarted). Right after OpenCode compacts, the block isn't shown until its next reply, as OpenCode itself has no count then. Two gaps are left: an OpenCode that hasn't sent anything since it started can show a session another short-lived OpenCode wrote in that folder, until its own first message; and with several Pi in one folder, a terminal whose Pi did `/new` keeps showing that terminal's previous session, because nothing on disk tells that apart from another Pi writing.
- **A failing token count says so too.** It keeps its last good numbers, dimmed.
- **Narrow window?** Bars go first, then labels, then the time on calm windows. Percents and providers stay.

## Install

Ask your Herdr agent to add this repository:

```text
Add the Herdr mod github.com/nozikov/herdr-usage-limits to my status bar
```

Or by hand, on macOS or Linux, with the `claude` or `codex` CLI signed in, OpenCode
or Pi installed (OpenCode's session block also needs `sqlite3`), or an OpenCode Go key
in OpenCode's or Pi's `auth.json`:

```sh
git clone https://github.com/nozikov/herdr-usage-limits.git
cp -R herdr-usage-limits/mods/usage-limits ~/.config/herdr-app/mods/
herdr-app do layout.clone '{"name":"main","as":"my-main"}'
```

Then, in `~/.config/herdr-app/layouts/my-main.json`, replace the `status` block with
this row:

```json
{ "id": "status-row", "type": "row", "size": { "px": 28 }, "resizable": false, "children": [
  { "id": "status", "type": "block", "size": { "weight": 1 }, "content": { "mod": "workspace-status" } },
  { "id": "usage-limits", "type": "block", "size": { "weight": 2.2 }, "min": 130,
    "content": { "mod": "usage-limits" } } ] }
```

Give the block more weight if you want the bars to stay when a window gets tight.
If your status row is drawn without lines, `"props": { "border": false }` in the
`usage-limits` content drops the line above the bar.

### Several Claude accounts

If you run Claude Code with more than one config folder (`CLAUDE_CONFIG_DIR`), list them
in the block's props. Each one is its own provider: its own group on the bar, its own
section in the panel with its plan, its own row in the settings.

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/accounts-bar.png" width="100%" alt="The status bar with two Claude accounts: the second named work, with a dot before its icon because the focused session runs on it">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/accounts-card.png" width="440" alt="The hover panel with two Claude accounts, Claude on Max and Claude Work on Pro, the second marked with a dot and this session, then Codex, OpenCode and Pi">
</p>

```json
{ "id": "usage-limits", "type": "block", "size": { "weight": 2.2 }, "min": 130,
  "content": { "mod": "usage-limits", "props": { "claudeAccounts": [
    { "configDir": "~/.claude" },
    { "configDir": "~/.claude-work", "name": "Claude Work" } ] } } }
```

- `configDir` is required; `~/` is your home. `name` and `id` are optional. The first
  account keeps the id `claude` and the name Claude, and so your saved choices for it;
  the others get `claude-<suffix>` from the folder, e.g. `claude-work` and Claude Work.
- On the bar the first account looks as before. The others add a short name after
  the icon: `work`.
- The account the focused terminal's Claude Code runs on gets a dot before its icon,
  and a dot and "this session" in its panel header. Another agent, or none: no dot.
- Each account's `claude` is asked on its own, every 5 minutes.
- `~/.claude` is asked with `CLAUDE_CONFIG_DIR` unset, as Claude Code's default sign-in
  expects.
- Without `claudeAccounts`, nothing changes: one Claude, from Herdr's own environment.

### Antigravity (agy)

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/agy-bar.png" width="100%" alt="The status bar with Claude, Codex and Antigravity: Gemini's 5-hour and weekly limits">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/nozikov/herdr-usage-limits/main/assets/agy-card.png" width="440" alt="The hover panel with Antigravity: 5-hour and weekly for Gemini, and 5-hour and weekly for the other models">
</p>

Nothing to set up: install `agy` (1.1.11 or newer), sign in once, and its limits are there.

- The bar shows Gemini's 5-hour and weekly limits. The panel adds `others`: the Claude
  and GPT models you run inside Antigravity, on Antigravity's quota, not your own Claude
  subscription. They're off the bar by default; tick them in the settings to put them there.
- Every 5 minutes the mod asks `agy -p "/usage"`, which answers from your account with no
  prompt sent: no tokens, no conversation. The plan's name isn't in the answer, so the
  panel shows none. Your plan decides which limits there are: Starter has weekly ones only.
- Before asking it checks that agy is signed in (`agy models`), because a signed-out agy
  would open its sign-in page in your browser. Signed out, the panel says so instead.
- Set up the status line hook of an earlier version? Remove `statusLine` from
  `~/.gemini/antigravity-cli/settings.json`; its script is gone.
- Without agy installed (`agy` on your PATH or in `~/.local/bin`), Antigravity stays off
  the bar and out of the panel, as Codex does.

## What it runs

- `sh`, your `claude` CLI, your `codex` CLI and your `agy` CLI, each briefly, every 5 minutes. They use their own sign-ins and talk to Anthropic, OpenAI and Google. Apart from the OpenCode Go request below, the mod makes no network requests itself.
- `curl`, once every 5 minutes, to `https://opencode.ai/zen/go/v1/usage`, with the
  personal API key from `$HERDR_USAGE_OPENCODE_GO_KEY`, or from the `opencode-go` (or
  `opencode`) entry of `~/.local/share/opencode/auth.json`, `~/.config/opencode/auth.json`
  or `~/.pi/agent/auth.json`. OAuth access tokens are not used, as the mod can't refresh
  them. `HERDR_USAGE_OPENCODE_GO_AUTH` picks another file and `HERDR_USAGE_OPENCODE_GO_ORG`
  adds a workspace header. The key goes to curl on stdin and stays out of `ps` and disk.
  This is the only request the mod makes itself; only percentages and reset times come back.
- OpenCode's local database, read-only, for today's and seven calendar days' tokens.
  This works for both storage formats, including OpenCode installed through NVM and
  legacy CLIs without `stats --json`. Only numeric totals reach the mod. If no database
  exists, it falls back to `opencode stats --days 0 --json` and `--days 7 --json`.
  An explicit `HERDR_USAGE_OPENCODE_BIN` override also selects that CLI path.
- `hc`, to find the agent in the focused terminal, `lsof`, to find Codex's open session file, and `ps` and `lsof`, to find an OpenCode or Pi process's folder and start time. `ps` also lists your processes, to count the copies of that agent in the folder; their names and arguments stay on your machine.
- `python3` (standard library only) for Codex session statistics: it inspects the
  terminal process and its children, reads the identified rollout as JSON, and uses
  Codex's `state_*.sqlite` index read-only for writer-lock lookup and the session picker.
  The picker passes session IDs and titles to the mod; rollout message text stays in
  the helper. `CODEX_HOME` and `CODEX_SQLITE_HOME` are respected.
- It reads no token or credential file other than the OpenCode Go key above.
- It reads the focused session's log (`~/.claude/projects/`, `~/.codex/sessions/`), which holds your conversation. `helpers/session.sh` passes on numbers only. `~/.codex/sessions/**/*.jsonl` is also the fallback for Codex's limits.
- For OpenCode's session it reads OpenCode's database (`$XDG_DATA_HOME/opencode/opencode.db`, by default `~/.local/share/opencode/opencode.db`) with `sqlite3`, read-only. For Pi it reads Pi's session files (`~/.pi/agent/sessions/`): the focused session's, and those written in the last 8 days for the tokens. Both hold your conversation. `helpers/session.sh` and `helpers/pi-spend.sh` pass on only numbers (counts and times) and a model id. It never runs `pi`.

  OpenCode's storage adapters live in `helpers/opencode/`: `legacy.sql` reads
  `session` / `message` / `part`, and `current.sql` reads `session_v2` / `session_message`.
  `opencode-db.sh` detects available schemas, and `session.sql` applies one shared
  selection and counting policy. Empty migration tables do not override legacy messages;
  duplicate migrated session IDs are deduplicated, and distinct sessions remain ambiguous.
  The helper creates connection-local TEMP views in a read-only transaction and never
  changes OpenCode's database. Legacy compaction requests and synthetic continuations
  are excluded from user-call counts; only successful compactions reset context.
  Separate spend adapters include paid compactions and subagents, aggregate from local
  midnight (today and six previous days), and deduplicate migrated session IDs.
- It sends no prompt and starts no turn, so it uses no model time.
- With `claudeAccounts`, each account's `claude` is asked with its own `CLAUDE_CONFIG_DIR`, and the focused session's log is looked up in each account's folder.
- For Antigravity it runs `agy --version`, `agy models` and `agy -p "/usage"`, with their log sent to a temporary folder that is deleted after. agy keeps its own small state files, as on any run.
- It changes no Claude Code, Codex, OpenCode, Pi or Antigravity settings.

> [!NOTE]
> `get_usage` is an internal Claude Code interface, checked on 2.1.317. If an update changes it, Claude shows `!` with the error instead of numbers.

## Develop

```sh
rsync -a --delete mods/usage-limits/ ~/.config/herdr-app/mods/usage-limits/
npm test                                    # node --test, no dependencies
herdr-app check ~/.config/herdr-app/mods/usage-limits
```

Copy the mod, don't symlink it: Herdr won't load icons through a link that leaves its
home, so ↻ and ⚙ would be blank. It doesn't hot-reload either: after copying, switch
layouts away and back (`herdr-app do layout.switch '{"name":"main"}'`, then your layout).

[RECIPE.md](RECIPE.md) is the brief to build the mod from scratch. A new provider is
one file in `providers/` plus its helper; `kind: "spend"` makes it count tokens instead
of limits. A new agent for "This session" is a mode in `helpers/session.sh` and its
Herdr name in `SESSION_MODE_BY_APP` in `io/helpers.js`.

## Credits

The approach for Claude's `get_usage` comes from
[jmalicki/herdr-mod-ai-usage](https://github.com/jmalicki/herdr-mod-ai-usage) (MIT).
Screenshots are the real mod in a demo window, with sample numbers.
The panel's icons are from [Lucide](https://lucide.dev) (ISC).

## License

[MIT](LICENSE)
