import { oneLine } from "./mission.mjs";
import { args, asked, endHelpers, finished, interrupted, plain, ranCommand, record, retitle, setTasks, startHelper, string, userSaid } from "./track.mjs";

const RUNNING = /Process running with session ID (\d+)/;

function codexCall(track, payload, at) {
  const id = string(payload.call_id);
  const input = args(payload.arguments);
  const running = `session:${input.session_id}`;
  if (payload.name === "update_plan") setTasks(track, input.plan, at);
  else if (payload.name === "request_user_input") asked(track, id, input, at);
  else if (payload.name === "spawn_agent") startHelper(track, id, string(input.message) || string(input.task_name), at);
  else if (payload.name === "close_agent") endHelpers(track, (helper) => helper.job === string(input.target), at);
  else if (payload.name === "write_stdin" && track.commands[running]) track.commands[id] = track.commands[running];
  else ranCommand(track, id, string(input.cmd) || plain(input.command));
}

function codexOutput(track, payload, at) {
  const id = string(payload.call_id);
  const output = plain(payload.output);
  const command = track.commands[id];
  const session = RUNNING.exec(output)?.[1];
  finished(track, id, output, at);
  if (command && session) track.commands[`session:${session}`] = command;
  if (!track.helpers.some((helper) => !helper.finishedAt)) return;
  // Sub-agents: spawn answers with the agent's id, wait with the state of each.
  const result = args(output);
  const spawned = track.helpers.find((helper) => helper.id === id);
  if (spawned) spawned.job = string(result.agent_id) || string(result.task_name) || undefined;
  const done = Object.entries(record(result.status)).filter(([, state]) => record(state).completed !== undefined || record(state).errored !== undefined);
  endHelpers(track, (helper) => done.some(([job]) => job === helper.job), at);
}

export const codex = {
  wants: (raw) => !/"type":"(?:reasoning|token_count|agent_message|world_state|web_search_\w+)"/.test(raw.slice(0, 200)),
  fold(track, line, at) {
    const payload = record(line.payload);
    const id = string(payload.call_id);
    if (payload.type === "user_message") userSaid(track, string(payload.message), at);
    else if (payload.type === "turn_aborted") interrupted(track);
    else if (payload.type === "thread_name_updated") retitle(track, payload.thread_name);
    else if (payload.type === "thread_goal_updated") track.mission.goal = oneLine(string(record(payload.goal).objective), 200) || undefined;
    else if (payload.type === "function_call") codexCall(track, payload, at);
    else if (payload.type === "custom_tool_call") ranCommand(track, id, string(payload.input));
    else if (payload.type === "function_call_output" || payload.type === "custom_tool_call_output") codexOutput(track, payload, at);
  },
};
