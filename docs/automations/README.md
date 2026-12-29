# Automations

Runs a coding agent with a prompt in a folder when a trigger fires: a schedule, **Run now**, an
agent that is done or needs you, a file change or a git change. A check script can skip the run; a
pre-script and a post-script run before and after the agent.

## Origin

By Douglas Cunha, MIT (`mods/automations/LICENSE`), from
[dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods/tree/main/automations-app). The
upstream README documents triggers, variables, script kinds and the result file.

## Places

| Place | What you get |
|---|---|
| `status` (default) | `automations` or `2 running` in the status row. A click opens the dialog. |
| `side` | The list, form and history in a panel. Narrow widths stack the rows. |
| `popup` | No block: `mod.open:automations`, or **Automations** in the command palette. |

## Who runs them

Every shown copy can be the runner. One holds the lease `shared("automations.leader")`, renews it
every 15 s and runs the automations; a lease older than 45 s is free.

- With the status item or the side panel in the shown layout, they run while Herdr is open. A block
  that was never shown (a hidden column) has not started yet.
- With only the dialog, they run **only while it is open**, and the dialog says so. Closing it
  during a check or pre-script marks that run as interrupted. Times that passed while it was closed
  are skipped, except for automations with **Catch up**, which run once when it opens again.
- After the mod's files change (an update), the new runner waits up to 45 s for the old lease.

Installing starts nothing: there are no automations until you write one, and a new one is manual.

## Changes from the original

- PowerMods Core and mods-hub are not needed. The original only took one helper from the Core
  client (how to hand a prompt to an agent), now `agent.js`. Neither of them runs automations, so
  having them installed does not start anything twice. `kit.json` is gone.
- The runner was the status item only; now any place runs.
- A lease of another build is no longer taken at once, so 2 windows or copies cannot steal it from
  each other. A closing copy keeps the time it last lived, so **Catch up** works after a restart.
- After a sleep the holder keeps the lease; a clock set back neither starts a time twice nor keeps
  a dead lease alive.
- A key command (`run-<id>`, `open`) is taken by one copy, and a **Run now** older than 2 minutes
  is dropped.
- Quoting: `{prompt}` in a custom command stays one argument even inside your own quotes;
  `{prompt_file}` and `{run_dir}` stay literal; a chosen script file is never run as shell text;
  a prompt that starts with `-` cannot be read as a flag; a run id cannot point outside the runs
  folder. This also holds inside `$( )` and backticks.
- A chosen script file with a bare name runs from the folder (`./name`), not from `PATH`.
- Clock changes: each wall-clock time of a daily, weekdays or cron schedule runs once. A repeated
  one runs the first time; the skipped ones run once, when the clock jumps. An interval counts
  real time.
- Interactive runs adopt only a new terminal with the run's folder, agent, arguments and prompt and
  no parent. If none or more than one fits, the run fails and no terminal is touched. A tab you
  added panes to is not closed: only the agent's terminal ends.
- A run goes on waiting while `hc` cannot answer; its timeout still applies.
- A queued trigger survives a restart of the runner.
- An automation written by hand without an `id` gets one, written into the file.

## Data

`data/automations.json`, `data/automation-runs.json`, `data/automation-runs/` and the
`automations.*` shared keys are those of the original: nothing is converted.
