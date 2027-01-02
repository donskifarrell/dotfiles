import type { Context } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { MachineProcess, MachineProcessStarter } from "@earendil-works/pi-roam/v1/worker/environments";

// One outstanding line per helper. Killing the pipe on cancellation ensures a
// delayed reply can never be mistaken for the next caller's search results.
class Index {
	private process?: MachineProcess;
	private pending?: (line: string | Error) => void;
	private decoder = new TextDecoder();
	private buffer = "";
	closed = false;
	async open(start: MachineProcessStarter, env: ExecutionEnv, executable: string, ctx: Context) {
		const child = await start.start(
			env,
			{
				argv: [executable],
				env: { NODE_OPTIONS: "", NODE_PATH: "" },
				onStdout: (chunk) => {
					this.buffer += this.decoder.decode(chunk, { stream: true });
					if (this.buffer.length > 262144) {
						this.close("FFF exceeded the protocol limit");
						return;
					}
					if (!this.buffer.includes("\n")) return;
					if (!this.pending || this.buffer.indexOf("\n") !== this.buffer.length - 1) {
						this.close("Unexpected FFF output");
						return;
					}
					const line = this.buffer.trim();
					this.buffer = "";
					this.pending(line);
				},
			},
			ctx,
		);
		this.process = child;
		child.exited.then(
			() => this.close(),
			() => this.close(),
		);
		if (this.closed) child.close();
	}
	close(reason = "FFF stopped. Check the selected folder and refresh the jail if the runtime changed.") {
		if (this.closed) return;
		this.closed = true;
		this.pending?.(new Error(reason));
		this.process?.close();
	}
	async ask(request: string, ctx: Context) {
		const child = this.process;
		if (!child || this.closed) throw new Error("FFF unavailable");
		const signal = ctx.abortSignal;
		signal?.throwIfAborted();
		const abort = () => this.close("Search cancelled");
		signal?.addEventListener("abort", abort, { once: true });
		const timeout = setTimeout(() => this.close("FFF timed out"), 45000);
		try {
			const line = await new Promise<string>((resolve, reject) => {
				this.pending = (value) => (value instanceof Error ? reject(value) : resolve(value));
				child.write(request + "\n");
			});
			const reply = JSON.parse(line);
			if (typeof reply.error === "string") throw new Error(reply.error);
			if (typeof reply.text !== "string") throw new Error("Invalid FFF response");
			return reply.text;
		} finally {
			clearTimeout(timeout);
			signal?.removeEventListener("abort", abort);
			this.pending = undefined;
		}
	}
}

// Bound memory to one active folder per session worker. Never use host fs/spawn.
export class Searches {
	private active?: { key: string; index: Index };
	private tail = Promise.resolve();
	private timer?: ReturnType<typeof setTimeout>;
	private stopped = false;
	private reset() {
		clearTimeout(this.timer);
		this.active?.index.close();
		this.active = undefined;
	}
	close() {
		this.stopped = true;
		this.reset();
	}
	search(
		env: ExecutionEnv,
		request: string,
		ctx: Context,
		executable: string,
		start: MachineProcessStarter,
		authorise: () => Promise<void>,
	) {
		const run = this.tail.then(async () => {
			ctx.abortSignal?.throwIfAborted();
			if (!executable.startsWith("/")) throw new Error("Install the Nix-built FFF plugin");
			try {
				await authorise();
			} catch (error) {
				this.reset();
				throw error;
			}
			if (this.stopped) throw new Error("Worker closed");
			const key = JSON.stringify([env.id, env.cwd]);
			clearTimeout(this.timer);
			try {
				if (this.active?.key !== key || this.active.index.closed) {
					this.reset();
					const index = new Index();
					this.active = { key, index };
					await index.open(start, env, executable, ctx);
				}
				return await this.active.index.ask(request, ctx);
			} catch (error) {
				this.reset();
				throw error;
			} finally {
				if (this.active) this.timer = setTimeout(() => this.reset(), 120000);
			}
		});
		this.tail = run.then(
			() => {},
			() => {},
		);
		return run;
	}
}
