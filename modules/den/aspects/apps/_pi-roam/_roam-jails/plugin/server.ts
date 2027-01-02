import { backend } from "./backend.js";
import { execFile } from "node:child_process";
import { readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";
import {
  allow,
  checkValue,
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
import {
  type Approval,
  Design,
  Jail,
  jails,
  messages,
  Plan,
  Refresh,
  Target,
} from "./contract.js";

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
    save: method(
      obj({ machine: MachineId, value: RecordSchema, previous: str() }),
    ),
    remove: method(MachineId),
  },
});
async function lookup(
  store: Reference<typeof Store>,
  machine: MachineId,
  ctx: Context,
) {
  const row = await store.records.get(machine, ctx);
  if (!row?.launcher.startsWith("/")) throw new Error("No approved launcher");
  return row.launcher;
}
async function run(...args: string[]) {
  if (!backend.startsWith("/"))
    throw new Error("Expected absolute backend path");
  const { stdout } = await promisify(execFile)(backend, args, {
    cwd: "/",
    timeout: 600000,
    maxBuffer: 1024 * 1024,
  });
  return JSON.parse(stdout);
}
type Request = Omit<Approval, "digest" | "overwriteConfirmed">;
async function inspect(
  store: Reference<typeof Store>,
  { root, draft, save }: Request,
  ctx: Context,
): Promise<Plan> {
  await store.guard(root, ctx);
  const plan = await run("inspect", root, draft, String(save));
  const error = checkValue(Plan, plan);
  if (error) throw new Error("Invalid plan: " + error);
  if (
    plan.root !== root ||
    !plan.digest ||
    plan.sources.length !== plan.config.mounts.length
  )
    throw new Error("Invalid project or mounts");
  for (const source of plan.sources) await store.guard(source, ctx);
  return plan;
}
async function build(
  plan: Plan,
  { draft, save }: Request,
  file: boolean,
  overwriteConfirmed = false,
) {
  if (save && plan.hasJail && !overwriteConfirmed)
    throw new Error("Confirm replacement of jail.nix");
  const flags = save && plan.hasJail ? ["--replace"] : [];
  const { launcher } = await run(
    "build",
    plan.root,
    plan.digest,
    draft,
    String(save),
    ...flags,
  );
  if (typeof launcher !== "string" || !launcher.startsWith("/"))
    throw new Error("Invalid launcher");
  return { launcher, summary: JSON.stringify({ plan, file }) };
}
export default defineFacet((host) => {
  host.serve(Store, (_, self) => {
    const records = self.document(Records);
    const runtime = self.registry(ServerRuntime);
    return {
      records,
      guard: async (root) => {
        if (
          !root.startsWith("/") ||
          root === "/" ||
          (await realpath(root)) !== root
        )
          throw new Error("Select a canonical absolute directory");
        const { dataDir, stateDir } = runtime.value;
        for (const dir of [dataDir, stateDir]) {
          const path = await realpath(dir);
          if (
            root === path ||
            root.startsWith(path + "/") ||
            path.startsWith(root + "/")
          )
            throw new Error("Refusing to mount Pi state");
        }
        return null;
      },
      save: async ({ machine, value, previous }, ctx) => {
        await records.change(
          machine,
          (d) => {
            if (d.launcher !== previous)
              throw new Error("Approval changed; review again");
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
      inspect: async (request, ctx) =>
        inspect(await ctx.get(Store, {}), request, ctx),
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
        const { plan: saved, file } = JSON.parse(row.summary);
        if (typeof file !== "boolean" || checkValue(Plan, saved))
          throw new Error("Invalid saved configuration");
        const request = {
          root: saved.root,
          draft: file ? "" : JSON.stringify(saved.config),
          save: false,
        };
        const plan = await inspect(store, request, ctx);
        if (file && !plan.hasJail)
          throw new Error(
            "Missing jail.nix; restore the file before refreshing",
          );
        return { plan, previous: row.launcher, request, file };
      }
      return {
        preview: async (ctx) => {
          const { plan, previous } = await current(ctx);
          return { plan, previous };
        },
        apply: async ({ previous, digest }, ctx) => {
          const next = await current(ctx);
          if (next.previous !== previous || next.plan.digest !== digest)
            throw new Error("Jail or configuration changed; review again");
          const value = await build(next.plan, next.request, next.file);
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
          const a = Object.hasOwn(answers, machine)
            ? answers[machine]
            : undefined;
          return a?.kind === Jail.name && machineAvailable(caller, a)
            ? allow({})
            : no;
        });
      },
    },
  );
  thingServer(host, Jail, {
    policy: { restrict: {} },
    implement: ({ thing, self }) => {
      const record = self.get(Store, {}).records.at(thing);
      return {
        status: machineStatus(self, thing),
        summary: () => self.derive([record], ([r]) => r.summary),
      };
    },
    making: async ({ thing, input, by }, ctx) => {
      if (by.kind !== "person")
        throw new Error("Only a human owner can approve a jail");
      const owner = await ctx.get(OwnerAccess, {
        callerKey: callerKey({ kind: "person", person: by.person, name: "" }),
      });
      if (!owner.owner.value)
        throw new Error("Only an owner can approve a jail");
      const store = await ctx.get(Store, {});
      const plan = await inspect(store, input, ctx);
      if (plan.digest !== input.digest)
        throw new Error("Project changed; inspect it again");
      let file = input.save || (plan.hasJail && !input.draft);
      if (!file && plan.hasJail) {
        const disk = await inspect(
          store,
          { root: input.root, draft: "", save: false },
          ctx,
        );
        file = disk.hasJail && isDeepStrictEqual(disk.config, plan.config);
      }
      const value = await build(plan, input, file, input.overwriteConfirmed);
      await store.save({ machine: thing, value, previous: "" }, ctx);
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
          const env = new RemoteExecutionEnv({
            connection,
            id: `df.jails:${machine}`,
            cwd: "/",
          });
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
