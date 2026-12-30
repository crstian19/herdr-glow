# Mission control

A panel that shows what the agent you are in is doing: its goal, a short recap, your last
request, what it needs from you, its tasks and sub-agents, and the pull requests it opened.
It follows the focused agent. By itself it reads the session each agent already saves, which tells
which tasks and pull requests there are, but not what they were for. For that, let the agent keep
its own list (next section).

```sh
node bin/herdr-modules.mjs add mission-control                # beside the panes
node bin/herdr-modules.mjs add mission-control --place bottom # columns under the panes
node bin/herdr-modules.mjs add mission-control --place status # one line: "2 need you · 3/5 · #17"
```

It also opens as a popup from the command palette. Needs Node on the `PATH` (22.5 or later for
OpenCode and Crush).

## Let the agent explain itself

The agent writes, in words, what waits on you, what is under way and what it finished:

```text
Sell the $4 plan in India
Needs you
! Send the launch email            12m
  To 103 free users. Read the test email, then press send.
Done
✓ shop#17                 10:40 · 1h 05m
  The checkout takes the new plan.
```

It does so with a command of this module. The command puts the times, keeps what was done before,
and refuses a line that gives a name and explains nothing.

**Claude Code**: add this to `hooks` in `~/.claude/settings.json`, once for each of `SessionStart`,
`UserPromptSubmit` and `PostToolUse`. It gives the agent the rules when a session starts, resumes or
is compacted, and reminds it after a pull request changes or after many steps without news.

```json
{ "hooks": [{ "type": "command", "timeout": 10,
  "command": "f=\"$HOME/.config/herdr-app/mods/mission-control/agent/mission.mjs\"; [ -z \"$HC_TERMINAL_ID\" ] || [ ! -f \"$f\" ] || node \"$f\" hook" }] }
```

**pi**: install [pi-crstian](https://github.com/crstian19/pi-crstian). Its `mission` tool does the same.

**Any other agent that runs shell commands**: put what this prints in its instructions file.

```sh
node ~/.config/herdr-app/mods/mission-control/agent/mission.mjs rules
```

`mission.mjs show` prints the list of the current session. Without a list, the panel shows what the
session tells, as before. Keeping it costs the agent a few hundred tokens per session and per change.

## What each agent gives

| Agent | Goal or title | Tasks | Pull requests | Questions | Sub-agents |
|---|---|---|---|---|---|
| Claude Code | title, recap | yes | yes | yes, and plan approval | yes |
| Codex | title, goal | plan | yes | yes | yes |
| pi | title; goal and needs with the `mission` extension | `todo` tool | yes | yes | no: pi has no such tool |
| omp | title | `todo` tool | yes | yes | `task` tool |
| Antigravity (`agy`) | first request | steps | yes | no: not in its transcript | no |
| Gemini CLI | summary | todos | yes | yes | no |
| Kimi | your session title | todos | yes | yes | `Task` tool |
| OpenCode | title | todos | yes | yes | `task` tool |
| Crush | title | todos | yes | no: it does not ask | `agent` tool |

Every agent also gives your last request. A tool that asks for permission shows as "Needs you"
when Herdr marks the terminal as blocked, without the question's words.

A pull request is listed when the agent's own shell ran `gh pr create` or `glab mr create`
(Claude Code also records the ones it links). Sub-agents are not counted in the progress bar.

## Limits

- Which session belongs to a terminal comes from the labels Herdr keeps, what Claude Code
  registers for its process (`~/.claude/sessions`), the agent's command line, or the file its
  process holds open (Codex, on Linux). With none of these it is the one written since the
  agent started, but only when no other agent of the same kind runs in that folder. Else the
  panel says so and shows nothing.
- An agent other than Claude Code started with `--resume` that later opens a new session, with
  no label, keeps showing the resumed one.
- A second agent that has already exited can still have left the newest file in the folder.
- On another machine (`box/t7`) the reader is sent along with each read and needs Node and `hc`
  there. Without Node, only pi's extension state can be shown.
- An agent with no session id of its own (Antigravity, a new Codex) keeps its list by terminal, so
  resuming it in another terminal starts a new list.
- Gemini CLI and Kimi were written from their formats and invented examples, not checked
  against a long real session.

## Privacy

It reads files on your machine and sends nothing anywhere. To tell agents in one folder apart it
also reads the process list (`ps`, and `lsof` on macOS). It reads the agents' session folders
(`~/.claude/projects`, `~/.claude/sessions`, `~/.codex/sessions`, `~/.pi/agent/sessions`, `~/.omp/agent/sessions`,
`~/.gemini`, `~/.kimi/sessions`, OpenCode's database and a project's `.crush/crush.db`). Its only
files are caches in `~/.local/state/pi-crstian/mission/agents`, readable by you alone, which hold
the goal, last request and tasks. The lists agents write are in `lists` beside them, with the same permissions. Those not touched for 30 days are removed. On another machine
it reads that machine's files and brings the result here over Herdr's connection. A click on a
pull request opens it in your browser.

## Keys

`Ctrl+Shift+G` shows or hides the panel (the popup when there is no panel). With the keyboard in
it:

| Key | Does |
|---|---|
| `j` `k`, arrows | move |
| `Enter` | open the link of the selected line |
| `o`, `1` to `9` | open the first pull request, or that one, counting from the top |
| `Esc`, `h`, left | back to the terminal (closes the popup) |
| `q` | hide the panel |
