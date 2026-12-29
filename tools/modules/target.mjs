import { refusal } from "./place.mjs";
import { layoutFile } from "./session.mjs";

const WAIT_STEPS = 50;
const WAIT_MS = 100;

export function shownLayout(session, asked) {
  const name = asked ?? session.app.status()?.layout;
  if (name) layoutFile(name);
  return name ?? null;
}

function cloneName(session, name) {
  for (let n = 1; ; n++) {
    const as = n === 1 ? `${name}-modules` : `${name}-modules-${n}`;
    const existing = session.json(layoutFile(as), null);
    if (!existing) return { as, make: true };
    if (existing.cloned_from?.name === name) return { as, make: false };
  }
}

async function waitFor(session, rel) {
  for (let step = 0; step < WAIT_STEPS; step++) {
    if (session.tx.read(rel)) return;
    await new Promise((done) => { setTimeout(done, WAIT_MS); });
  }
  throw refusal(`Herdr did not write ${rel}`);
}

export async function editableLayout(session, name, clone) {
  if (!session.shipped(`layout:${name}`)) return { name, read: name };
  const command = `herdr-app do layout.clone '{"name":"${name}","as":"<your name>"}'`;
  if (!clone) throw refusal(`${name} is a layout Herdr ships, so it is read-only. Run again with --clone, or clone it yourself: ${command}`);
  const { as, make } = cloneName(session, name);
  if (session.dryRun) {
    session.say(`would ${make ? "clone" : "use the clone of"} ${name} as ${as}`);
    return { name: as, read: make ? name : as };
  }
  if (!session.app.status()) throw refusal(`--clone needs Herdr running: ${command}`);
  if (make) session.app.run("layout.clone", { name, as });
  else session.app.run("layout.switch", { name: as });
  await waitFor(session, layoutFile(as));
  session.say(`Using ${as}, a clone of ${name}`);
  return { name: as, read: as };
}
