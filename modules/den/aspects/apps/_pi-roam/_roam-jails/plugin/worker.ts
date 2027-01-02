import {
  contribute,
  defineFacet,
  type Context,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
  chord,
  Connection,
  connectionFetch,
  openProcess,
  RemoteExecutionEnv,
  remoteUploadsDir,
} from "@earendil-works/pi-roam/v1/worker";
import { MachineEnvs } from "@earendil-works/pi-roam/v1/worker/environments";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Jail, jails, Target } from "./contract.js";

function connect(launcher: string) {
  const connection = new Connection({ command: [launcher] });
  const http = connectionFetch(connection);
  return {
    launcher,
    connection,
    http,
    close() {
      http.close();
      connection.close();
    },
  };
}
function pool() {
  const active = new Map<MachineId, ReturnType<typeof connect>>();
  let closed = false;
  return {
    async get(machine: MachineId, workspace: WorkspaceId, ctx: Context) {
      // Re-check live Work permission even when a daemon already exists.
      const path = await chord(
        async (c) => (await c.get(Target, { workspace, machine })).launcher(c),
        ctx,
      );
      if (closed || !path.startsWith("/")) throw new Error("Jail unavailable");
      let opened = active.get(machine);
      if (opened?.launcher !== path) {
        opened?.close();
        opened = connect(path);
        active.set(machine, opened);
      }
      return opened;
    },
    close() {
      closed = true;
      for (const entry of active.values()) entry.close();
      active.clear();
    },
  };
}
export default defineFacet((host, self) => {
  thingHarness(self, Jail);
  contribute(host, jails.id("envs"), (part) => {
    const p = part.open(
      async () => pool(),
      (x) => x.close(),
    );
    part.contribute(MachineEnvs, [
      {
        kind: Jail.name,
        env: async (m, w, l, c) =>
          new RemoteExecutionEnv({
            connection: (await p.value.get(m, w, c)).connection,
            id: `df.jails:${m}`,
            cwd: l.folder,
          }),
        process: async (m, w, l, o, c) =>
          openProcess((await p.value.get(m, w, c)).connection, {
            ...o,
            cwd: l.folder,
          }),
        fetch: async (m, w, i, o, c) =>
          (await p.value.get(m, w, c)).http.fetch(i, o),
        uploads: async (m, w, c) =>
          remoteUploadsDir(
            await (await p.value.get(m, w, c)).connection.info(c.abortSignal),
          ),
      },
    ]);
  });
});
