// What Claude Code is told, and when, so that the list does not go stale. Pure: `mission.mjs`
// gives it the event, the list and what it remembered.
import { HEADINGS, writeMarkdown } from "./list.mjs";

const COUNT = { first: 10, again: 30 };
// What changes what the person has to know: a pull request opened, merged or closed.
const FORGE = /\b(?:gh\s+pr|glab\s+mr)\s+(?:create|new|merge|accept|close|reopen)\b|\/merge_requests\/\d+\/merge\b|\/pulls\/\d+\/merge\b/;

export const rules = (command) => `The person runs several agents at once and reads this session's state in a panel beside the chat, without reading the chat. You keep that panel's list with this command:

${command} <<'LIST'
# <the result this session is after, in one line>
## Needs you
- **<what they must do or decide>** Why, and what you recommend. [Where ↗](https://…)
## In progress
- **<what is under way>** What it does and what it waits for.
## Not started
- **<what comes later>** What it will give.
## Done
- **[repo#12](https://…)** What changed for them, in plain words.
LIST

- Write it when you start work that changes something or takes several steps, and again in the same step as each change: something started, finished, opened, merged, or waiting for an answer. A session of only questions needs none.
- Before you stop to wait for them, list what you wait for under ${HEADINGS.needs}, and take it out once it is settled.
- Each line must make sense to someone who has not read the chat: what changed or is missing, not a number or a file name alone. A pull request says what it does.
- Give every open item each time. Under ${HEADINGS.done} give only the new ones: the earlier ones stay. Never write times: the command adds them.
- Write in the language they use with you. Never from a sub-agent, never about other sessions' work, and do not mention the list in your replies. Leave out secrets.`;

const start = (list, command) =>
  list ? `${rules(command)}\n\nThe list of this session now:\n\n${writeMarkdown(list)}` : rules(command);

function onPrompt(list) {
  const needs = (list?.items ?? []).filter((item) => item.section === "needs");
  if (!needs.length) return "";
  return `The panel still says these wait on the person:\n${needs.map((item) => `- ${item.title}`).join("\n")}\nIf this message settles any, update the list in your next step.`;
}

/** Counts the tool calls since the list was last written, and says when it is time to write it. */
function onTool(event, list, memory, command) {
  const writtenAt = list?.updatedAt ?? 0;
  // Written by this very call, maybe beside the pull request it tells about.
  if (list && memory?.writtenAt !== writtenAt) return { memory: { writtenAt, calls: 0, forge: false }, say: "" };
  const fresh = memory ?? { writtenAt, calls: 0, forge: false };
  const next = { ...fresh, calls: fresh.calls + 1 };
  const how = `Update it with: ${command} <<'LIST' (run it with "rules" for the format).`;
  if (!fresh.forge && FORGE.test(String(event.tool_input?.command ?? ""))) {
    return { memory: { ...next, forge: true, calls: 0 }, say: `A pull request changed and the person's panel does not say so yet. ${how}` };
  }
  if (next.calls < (list ? COUNT.again : COUNT.first)) return { memory: next, say: "" };
  const why = list ? `The person's panel has not changed in ${next.calls} steps. If something was started, finished or is waiting, say so there.` : "The person's panel is still empty for this session.";
  // Without a list it asks again much later: this may be a session that needs none.
  return { memory: { ...next, calls: list ? 0 : COUNT.first - COUNT.again }, say: `${why} ${how}` };
}

/** `{ say, memory? }`: what to add to the agent's context, and what to remember. */
export function answer(event, { list, memory, command }) {
  if (event.agent_id) return { say: "" };
  if (event.hook_event_name === "SessionStart") return { say: start(list, command) };
  if (event.hook_event_name === "UserPromptSubmit") return { say: onPrompt(list) };
  if (event.hook_event_name === "PostToolUse") return onTool(event, list, memory, command);
  return { say: "" };
}
