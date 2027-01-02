import {
  arr,
  bool,
  editor,
  type IdOf,
  method,
  obj,
  Server,
  type Static,
  str,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Machine, MachineId } from "@earendil-works/pi-roam/v1/environments";

import { jailsPlugin as jails } from "./plugin.js";
export { jails };
export const messages = jails.messages({
  en: {
    title: "Local jail",
    inspect: "View jail configuration",
    denied: "This jail is not available here.",
  },
});
const request = {
  root: str({ min: 1, max: 4096 }),
  draft: str({ max: 65536 }),
  save: bool(),
};
export const Approval = obj({
  ...request,
  overwriteConfirmed: bool(),
  digest: str({ min: 1, max: 256 }),
});
export type Approval = Static<typeof Approval>;
const Config = obj({
  name: str(),
  readOnly: bool(),
  mounts: arr(obj({ source: str(), target: str(), readOnly: bool() })),
  packages: arr(str()),
  network: obj({
    host: bool(),
    lan: bool(),
    tailscale: bool(),
    internet: str(),
    exitNode: str(),
  }),
  nix: obj({ enable: bool() }),
  devenv: obj({ enable: bool() }),
});
export type Config = Static<typeof Config>;
export const Plan = obj({
  root: str(),
  name: str(),
  digest: str(),
  hasJail: bool(),
  hasDevenv: bool(),
  config: Config,
  generated: str(),
  summary: str(),
  sources: arr(str()),
});
export type Plan = Static<typeof Plan>;
export const Jail = jails.thing("local", {
  implements: Machine,
  version: 1,
  make: { atLeast: editor, for: "people" },
  input: Approval,
  state: { summary: str() },
  ticks: {
    inspect: {
      label: messages.message("inspect"),
      atLeast: editor,
      for: "people",
      gives: ["summary"],
    },
  },
});
export type JailId = IdOf<typeof Jail>;
export const Design = jails.remote("design", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    browse: method(
      str({ max: 4096 }),
      obj({ root: str(), parent: str(), folders: arr(str()) }),
    ),
    inspect: method(obj(request), Plan),
  },
});
export const Target = jails.remote("target", {
  version: 1,
  params: { workspace: WorkspaceId, machine: MachineId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { launcher: method(undefined, str()) },
});

export const Refresh = jails.remote("refresh", {
  version: 1,
  params: { machine: MachineId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    preview: method(undefined, obj({ plan: Plan, previous: str() })),
    apply: method(obj({ previous: str(), digest: str() }), str()),
  },
});
