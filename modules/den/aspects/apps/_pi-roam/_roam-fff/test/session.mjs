import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { symlinkSync, writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { Workspace, BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { OneThing, Things, makeThing } from "@earendil-works/pi-roam/v1/server";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	testHarness,
	testServer,
	owner,
	builtInPlugin,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage as answer, fauxToolCall as call } from "@earendil-works/pi-roam/v1/worker";
import { Jail } from "./contract.ts";
import { backend } from "./backend.ts";
import { executable } from "./executable.ts";
import { Searches } from "./client.ts";

// A fake pipe makes launch counts and cross-machine cache separation deterministic.
const pool = new Searches();
let launches = 0,
	checks = 0;
const start = {
	async start(env, options) {
		launches++;
		return {
			exited: new Promise(() => {}),
			close() {},
			write() {
				options.onStdout(Buffer.from(JSON.stringify({ text: env.id }) + "\n"));
			},
		};
	},
};
const request = (id) =>
	pool.search({ id, cwd: "/workspace" }, "{}", ctx, executable, start, async () => {
		checks++;
	});
assert.deepEqual(await Promise.all([request("a"), request("a"), request("b")]), ["a", "a", "b"]);
assert.equal(launches, 2);
assert.equal(checks, 3);
pool.close();

const plugins = [process.env.FFF_PLUGIN, process.env.JAIL_PLUGIN];
const root = process.cwd() + "/project";
writeFileSync(root + "/reef.js", "// text\nconst kelpPlant = true;\n");
writeFileSync("outside.txt", "OnlyOutside");
symlinkSync("../outside.txt", root + "/outside.txt");
const server = await testServer({ plugins: [...plugins, TEST_MODEL_PROVIDER] }, ctx);
try {
	const user = await owner(server, ctx);
	const { digest } = JSON.parse(execFileSync(backend, ["inspect", root], { encoding: "utf8" }));
	const jail = await server.host.root(async (c) => {
		const things = await c.get(Things, {});
		const workspace = await things.pi({}, c);
		return (
			await makeThing(
				things,
				Jail,
				{ workspace, name: "Reef", input: { root, digest }, by: { kind: "person", person: user.person } },
				c,
			)
		).thing;
	}, ctx);
	const device = await server.host.root(
		async (c) => (await c.get(OneThing, { kind: ThisDevice.name })).thing.value,
		ctx,
	);
	for (const location of [
		{ machine: device, folder: root },
		{ machine: jail, folder: "/workspace" },
	]) {
		const h = await testHarness(server, { plugins: [...plugins, builtInPlugin("environments")], location }, ctx);
		try {
			const search = async (...calls) => {
				h.respond([answer(calls, { stopReason: "toolUse" }), answer("Done")]);
				const result = await h.ask("search", ctx);
				assert.equal(result.status, "done");
				return h.results().slice(-calls.length);
			};
			const results = await search(
				call("ffind", { query: "reef" }),
				call("ffgrep", { query: "kelpPlant" }),
				call("fffind", { pattern: "reef" }),
				call("ffgrep", { query: "OnlyOutside" }),
			);
			assert.deepEqual(
				results.map((r) => r.text),
				["reef.js", "reef.js:2: const kelpPlant = true;", "reef.js", "No matches."],
			);
			assert.ok(results.every((r) => !r.isError));
			// A previous successful search cannot authorise the cached index after Work goes.
			await server.host.root(async (c) => {
				const place = await c.get(Workspace, { workspace: h.workspace });
				await place.hideThing({ thing: location.machine, shown: false }, c);
			}, ctx);
			await pause(300);
			const [denied] = await search(call("ffgrep", { query: "kelpPlant" }));
			assert.equal(denied.isError, true);
			assert.doesNotMatch(denied.text, /kelpPlant/);
			assert.deepEqual(h.errors, []);
			console.log("PASS: native search, both aliases, outside symlink excluded, Work revoked:", location.folder);
		} finally {
			await h.close(ctx);
		}
	}
} finally {
	await server.close(ctx);
}
