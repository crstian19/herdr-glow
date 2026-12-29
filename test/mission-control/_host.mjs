import { registerHooks } from "node:module";

const HOST = new URL(import.meta.url).href;
registerHooks({
  resolve: (spec, context, next) => (["gpui-kit", "gpui-base", "herdr"].includes(spec) ? { url: HOST, shortCircuit: true } : next(spec, context)),
});

export const host = {};
export function reset(extra = {}) {
  Object.assign(host, { props: {}, layout: {}, focused: null, agents: [], runs: [], closed: [], texts: [], handlers: {}, exec: async () => ({ code: 0, stdout: "" }), ...extra });
}
reset();

function element() {
  const self = new Proxy({}, {
    get: (_target, key) => (...args) => {
      if (key === "when") {
        if (args[0]) args[1](self);
        return self;
      }
      if (key === "child" || key === "children") host.texts.push(...[args[0]].flat().filter((item) => typeof item === "string"));
      if (String(key).startsWith("on_")) host.handlers[key] = args.at(-1);
      return self;
    },
  });
  return self;
}

export function View() {}
export const div = element;
export const h_flex = element;
export const v_flex = element;
export const ScrollHandle = { new: () => ({ scroll_to_item() {} }) };
export const theme = () => new Proxy({}, { get: (_target, key) => String(key) });
export const props = () => host.props;
export const layout = () => host.layout;
export const focused = () => host.focused;
export const agents = () => host.agents;
export const terminals = () => [];
export const keys = () => [];
export const window = () => ({ visible: true, platform: "linux" });
export const appHome = () => "/app";
export const readTextFile = async (path) => `// ${path}`;
export const run = (...args) => host.runs.push(args);
export const closeOverlay = (id) => host.closed.push(id);
export const nextCommand = () => new Promise(() => {});
export const exec = (...args) => host.exec(...args);

export function fakeCx() {
  const cx = { pending: [], timer: { every() {}, after() {} }, notify() {}, stop_propagation() {} };
  cx.spawn = (task) => cx.pending.push(task(cx));
  cx.focus_handle = () => {
    let held = false;
    return { focus: () => { held = true; }, is_focused: () => held };
  };
  return cx;
}
