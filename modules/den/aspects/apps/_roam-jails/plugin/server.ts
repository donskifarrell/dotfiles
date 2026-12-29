import { backend } from "./backend.ts";
import { execFile } from "node:child_process";
import { readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { promisify } from "node:util";
import {
	allow,
	constant,
	contribute,
	defineFacet,
	deny,
	keyed,
	method,
	obj,
	str,
	type Context,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	admitOwner,
	callerKey,
	callerOfPrincipal,
	Connection,
	connectionFetch,
	givesTo,
	OwnerAccess,
	placedFolder,
	RemoteExecutionEnv,
	remoteUploadsDir,
	ServerRuntime,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import {
	keptTerminals,
	machineAvailable,
	machineGone,
	MachineHosts,
	machineStatus,
	reconnectMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { Design, Jail, jails, messages, type Plan, Refresh, Target } from "./contract.ts";

const RecordSchema = obj({ launcher: str(), summary: str() });
const Records = jails.document("records", {
	version: 1,
	schema: RecordSchema,
	keyed: true,
	persist: true,
	initial: () => ({ launcher: "", summary: "" }),
	checkpointWhen: () => true,
});
const Store = jails.local("store", {
	version: 1,
	params: {},
	members: {
		records: keyed(RecordSchema),
		guard: method(str()),
		save: method(obj({ machine: MachineId, value: RecordSchema, previous: str() })),
		remove: method(MachineId),
	},
});
async function lookup(store: Reference<typeof Store>, machine: MachineId, ctx: Context) {
	const row = await store.records.get(machine, ctx);
	if (!row?.launcher.startsWith("/")) throw new Error("No approved launcher");
	return row.launcher;
}
async function run(...args: string[]) {
	if (!backend.startsWith("/")) throw new Error("Expected absolute backend path");
	const { stdout } = await promisify(execFile)(backend, args, {
		cwd: "/",
		timeout: 600000,
		maxBuffer: 1024 * 1024,
	});
	return JSON.parse(stdout);
}
async function planFrom(root: string, command: "inspect" | "add"): Promise<Plan> {
	if (!root.startsWith("/") || (await realpath(root)) !== root)
		throw new Error("Select a canonical absolute path");
	const p = await run(command, root);
	if (
		p.root !== root ||
		![p.summary, p.name, p.digest].every((x) => typeof x === "string" && x.length) ||
		typeof p.hasJail !== "boolean"
	)
		throw new Error("Invalid plan");
	return { root, name: p.name, summary: p.summary, digest: p.digest, hasJail: p.hasJail };
}
async function inspect(root: string): Promise<Plan> {
	return planFrom(root, "inspect");
}
async function addConfig(root: string): Promise<Plan> {
	return planFrom(root, "add");
}
async function build(plan: Plan) {
	const { launcher } = await run("build", plan.root, plan.digest);
	if (typeof launcher !== "string" || !launcher.startsWith("/")) throw new Error("Invalid launcher");
	return { launcher, summary: ["Approval: " + plan.digest, "Root: " + plan.root, plan.summary].join("\n") };
}
// v1 saved only the display summary. Its mount line uses a restricted ASCII path.
function savedRoot(summary: string) {
	const root =
		/^Root: (\/[^\n]+)$/m.exec(summary)?.[1] ??
		/^(\/[^\n]+) \(including nested mounts\) -> \/workspace: (?:READ ONLY|READ\/WRITE)$/m.exec(summary)?.[1];
	if (!root) throw new Error("No saved project directory");
	return root;
}
export default defineFacet((host) => {
	host.serve(Store, (_, self) => {
		const records = self.document(Records);
		const runtime = self.registry(ServerRuntime);
		return {
			records,
			guard: async (root) => {
				const { dataDir, stateDir } = runtime.value;
				for (const dir of [dataDir, stateDir]) {
					const path = await realpath(dir);
					if (root === path || root.startsWith(path + "/") || path.startsWith(root + "/"))
						throw new Error("Refusing to mount Pi state");
				}
				return null;
			},
			save: async ({ machine, value, previous }, ctx) => {
				await records.change(
					machine,
					(d) => {
						if (d.launcher !== previous) throw new Error("Approval changed; review again");
						d.launcher = value.launcher;
						d.summary = value.summary;
					},
					ctx,
				);
				return null;
			},
			remove: async (machine, ctx) => {
				await records.retire(machine, ctx);
				return null;
			},
		};
	});
	host.serve(
		Design,
		() => ({
			inspect: async (root, ctx) => {
				await (await ctx.get(Store, {})).guard(root, ctx);
				return inspect(root);
			},
			addConfig: async (root, ctx) => {
				await (await ctx.get(Store, {})).guard(root, ctx);
				return addConfig(root);
			},
			browse: async (path) => {
				const root = await realpath(path || homedir());
				const folders = (await readdir(root, { withFileTypes: true }))
					.filter((d) => d.isDirectory())
					.map((d) => d.name)
					.sort();
				return { root, parent: dirname(root), folders };
			},
		}),
		{ admit: admitOwner },
	);
	host.serve(
		Refresh,
		({ machine }, _principal, _admitted, self) => {
			const store = self.get(Store, {});
			async function current(ctx: Context) {
				const row = await store.records.get(machine, ctx);
				if (!row?.launcher) throw new Error("Unknown jail");
				const root = savedRoot(row.summary);
				await store.guard(root, ctx);
				return { plan: await inspect(root), previous: row.launcher };
			}
			return {
				preview: current,
				apply: async ({ previous, digest }, ctx) => {
					const next = await current(ctx);
					if (next.previous !== previous || next.plan.digest !== digest)
						throw new Error("Jail or configuration changed; review again");
					const value = await build(next.plan);
					// Verify a fresh daemon before dropping the current connection.
					const probe = new Connection({ command: [value.launcher] });
					try {
						await probe.info(ctx.abortSignal);
					} finally {
						probe.close();
					}
					await store.save({ machine, value, previous }, ctx);
					await reconnectMachine(machine, ctx);
					return digest;
				},
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		Target,
		({ machine }, _principal, _admitted, self) => {
			const store = self.get(Store, {});
			return { launcher: (ctx) => lookup(store, machine, ctx) };
		},
		{
			admit: ({ workspace, machine }, principal, self) => {
				const caller = callerOfPrincipal(principal);
				const no = deny("Not working here", messages.message("denied"));
				if (caller.kind !== "agent") return constant(no);
				return self.derive([givesTo(self, workspace, caller)], ([answers]) => {
					const a = Object.hasOwn(answers, machine) ? answers[machine] : undefined;
					return a?.kind === Jail.name && machineAvailable(caller, a) ? allow({}) : no;
				});
			},
		},
	);
	thingServer(host, Jail, {
		policy: { restrict: {} },
		implement: ({ thing, self }) => {
			const record = self.get(Store, {}).records.at(thing);
			return { status: machineStatus(self, thing), summary: () => self.derive([record], ([r]) => r.summary) };
		},
		making: async ({ thing, input, by }, ctx) => {
			if (by.kind !== "person") throw new Error("Only a human owner can approve a jail");
			const owner = await ctx.get(OwnerAccess, {
				callerKey: callerKey({ kind: "person", person: by.person, name: "" }),
			});
			if (!owner.owner.value) throw new Error("Only an owner can approve a jail");
			await (await ctx.get(Store, {})).guard(input.root, ctx);
			const plan = await inspect(input.root);
			if (plan.digest !== input.digest) throw new Error("Project changed; inspect it again");
			const value = await build(plan);
			await (await ctx.get(Store, {})).save({ machine: thing, value, previous: "" }, ctx);
		},
		deleted: async (machine, ctx) => {
			await machineGone(machine, ctx);
			await (await ctx.get(Store, {})).remove(machine, ctx);
		},
	});
	contribute(host, jails.id("connector"), (self) => {
		const store = self.get(Store, {});
		self.contribute(MachineHosts, {
			kind: Jail.name,
			connect: async (machine, ctx) => {
				const launcher = await lookup(store, machine, ctx);
				const connection = new Connection({ command: [launcher] });
				try {
					const info = await connection.info(ctx.abortSignal);
					const env = new RemoteExecutionEnv({ connection, id: `df.jails:${machine}`, cwd: "/" });
					const placed = await placedFolder(env, info.home, ctx);
					if (!placed.ok) throw placed.error;
					const http = connectionFetch(connection);
					return {
						host: {
							env,
							hidden: [],
							platform: "posix",
							home: placed.value,
							uploads: remoteUploadsDir(info),
							terminals: keptTerminals(connection),
							fetch: http.fetch,
						},
						close() {
							http.close();
							connection.close();
						},
					};
				} catch (e) {
					connection.close();
					throw e;
				}
			},
		});
	});
});
