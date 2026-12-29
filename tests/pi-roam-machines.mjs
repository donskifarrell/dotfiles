// Run with the Nix-built pi-roam package path. Do not start a live server.
import assert from "node:assert/strict";
import { resolve } from "node:path";

const dist = resolve(process.argv[2], "lib/pi-roam/node_modules/@earendil-works/pi-roam/dist/src");
await import(`${dist}/api/v1/index.js`);
const { accessHere } = await import(`${dist}/things/rules.js`);
const { thingItemKey } = await import(`${dist}/things/contract.js`);
const kinds = {
  interfaceOf: (kind) => (kind === "instructions" ? "" : "pi.environments.machine"),
  lockedSeed: () => undefined,
  placeAtLeast: () => undefined,
  overrides: () => false,
};
const global = {
  things: new Map(["device", "ssh", "jail", "instructions"].map((kind) => [kind, { kind, at: "global" }])),
};
function workspace(above, kind, grants) {
  const switches = new Map(grants.map(([id, enabled]) => [thingItemKey(id), enabled]));
  return accessHere(above, { workspace: kind, kind, switches, showsThings: true, things: new Map() }, kinds);
}
const project = (grants) => workspace(global, "pi.coding.project", grants);
const session = (parent, grants) => workspace(parent, "pi.sessions.session", grants);
const names = (place) => [...place.things.keys()];
const selected = [["jail", true]];
assert.deepEqual(names(project([])), ["instructions"]);
assert.deepEqual(names(session(global, [])), ["instructions"]);
assert.deepEqual(names(session(project(selected), selected)), ["jail", "instructions"]);
global.things.set("new-host", { kind: "ssh", at: "global" });
const open = project([...selected, ["device", true]]);
assert.deepEqual(names(open), ["device", "jail", "instructions"]);
assert.deepEqual(names(session(open, selected)), ["jail", "instructions"]);
assert.deepEqual(names(session(project([["jail", false]]), selected)), ["instructions"]);
console.log("PASS: project/session opt-in, later hosts, parent revocation, ordinary inheritance");
