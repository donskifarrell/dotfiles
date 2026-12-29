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

import { jailsPlugin as jails } from "./plugin.ts";
export { jails };
export const messages = jails.messages({
	en: { title: "Local jail", inspect: "View jail configuration", denied: "This jail is not available here." },
});
export const Approval = obj({ root: str({ min: 1, max: 4096 }), digest: str({ min: 1, max: 256 }) });
export type Approval = Static<typeof Approval>;
const Plan = obj({ root: str(), name: str(), summary: str(), digest: str(), hasJail: bool() });
export type Plan = Static<typeof Plan>;
export const Jail = jails.thing("local", {
	implements: Machine,
	version: 1,
	make: { atLeast: editor, for: "people" },
	input: Approval,
	state: { summary: str() },
	ticks: { inspect: { label: messages.message("inspect"), atLeast: editor, for: "people", gives: ["summary"] } },
});
export type JailId = IdOf<typeof Jail>;
export const Design = jails.remote("design", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		browse: method(str({ max: 4096 }), obj({ root: str(), parent: str(), folders: arr(str()) })),
		inspect: method(str({ min: 1, max: 4096 }), Plan),
		addConfig: method(str({ min: 1, max: 4096 }), Plan),
	},
});
export const Target = jails.remote("target", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { launcher: method(undefined, str()) },
});

// Keep the initial machine contract and persisted documents compatible with v1.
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
