import {
  defineFacet,
  allow,
  constant,
  deny,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  hook,
  ToolTask,
  GenerationTask,
} from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Guard, Ready } from "./contract.js";
export default defineFacet((host, self) => {
  thingHarness(self, Guard, (things) =>
    things.some((t) => t.depth === 0)
      ? {
          hooks: [
            hook(ToolTask, {
              beforeTool: () => ({
                block: "Vulnix assessments cannot use tools.",
              }),
            }),
            hook(GenerationTask, {
              beforeProviderRequest: ({ payload }) => {
                if (!payload || typeof payload !== "object") return;
                const { tools, tool_choice, parallel_tool_calls, ...request } =
                  payload as Record<string, unknown>;
                return { payload: request };
              },
            }),
          ],
        }
      : {},
  );
  host.serve(
    Ready,
    (_, __, ___, part) => {
      const harness = part.registry(SessionHarness);
      return {
        check: async ({ thing }, ctx) => {
          const h = await until(harness, (v) => v !== undefined, ctx);
          await h?.ready(ctx);
          if ((await h?.objects?.given(Guard, thing, ctx)) !== "last")
            throw Error("Cannot confirm the assessment tool restriction.");
          return null;
        },
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === "server" ? allow({}) : deny("Server only")),
    },
  );
});
