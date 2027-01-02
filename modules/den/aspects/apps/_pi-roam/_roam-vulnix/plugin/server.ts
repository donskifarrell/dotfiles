import {
  defineFacet,
  sessionOf,
  type WorkspaceId,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  ServerRuntime,
  thingServer,
  makeWorkspace,
  makeThing,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Guard, Ready, Dashboard } from "./contract.js";
import { reports } from "./reports.js";

const project = "01a2c968-f97e-74a9-a1ad-d0391154b281" as WorkspaceId;
const model = {
  provider: "01a2bc1c-ad12-70d6-b22a-3c9eb585dd20",
  model: "gpt-6.2-sol",
  thinking: "high",
} as ModelChoice;
export default defineFacet((host) => {
  thingServer(host, Guard, { implement: () => ({}) });
  host.serve(
    Dashboard,
    (_, principal, __, self) => {
      const runtime = self.registry(ServerRuntime);
      return {
        refresh: () => reports(),
        start: async (_, ctx) => {
          const { person } = principal as Extract<
            PiRoamPrincipal,
            { kind: "person" }
          >;
          const by = { kind: "person" as const, person };
          const things = await ctx.get(Things, {});
          const { workspace } = await makeWorkspace(
            things,
            SessionWorkspace,
            {
              workspace: project,
              name: "Vulnix assessment",
              by,
              input: { shared: false, model },
            },
            ctx,
          );
          const { thing } = await makeThing(
            things,
            Guard,
            {
              workspace,
              name: "No tools during assessment",
              by,
              input: {},
            },
            ctx,
          );
          await runtime.value.host.root(async (root) => {
            const check = await root.get(Ready, {
              session: sessionOf(workspace),
            });
            await check.check({ thing }, root);
          }, ctx);
          return workspace;
        },
      };
    },
    { admit: admitOwner },
  );
});
