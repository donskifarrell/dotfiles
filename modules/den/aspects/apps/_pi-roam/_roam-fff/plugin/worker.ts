import {
  bool,
  contribute,
  defineFacet,
  forbidden,
  int,
  obj,
  oneOf,
  opt,
  str,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  MachineProcesses,
  MachineUploads,
} from "@earendil-works/pi-roam/v1/worker/environments";
import {
  againWhen,
  defineTool,
  managedPart,
  switchesTools,
  thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Search, switches } from "./contract.js";
import { fffPlugin } from "./plugin.js";
import { executable } from "./executable.js";
import { Searches } from "./client.js";

export default defineFacet((host, self) => {
  switchesTools(self, Search, {
    description: "FFF search settings",
    instructions: "ffind and fffind share the ffind switch.",
    names: switches,
    seed: "FFF search",
  });
  contribute(host, fffPlugin.id("search"), (part) => {
    const starts = part.registry(MachineProcesses);
    const machines = part.registry(MachineUploads);
    const pool = part.open(
      async () => new Searches(),
      (s) => s.close(),
    );
    let current: string | undefined;
    thingHarness(part, Search, (things) => {
      const nearest = things.at(-1);
      current = nearest?.thing;
      if (!nearest) return {};
      const use = withTicks(nearest.ref, "use");
      if (!use) return {};
      const off = use.disabled.value;
      const tools = (["ffgrep", "ffind", "fffind"] as const).flatMap((name) => {
        const flag = name === "ffgrep" ? "ffgrep" : "ffind";
        if (off.includes(flag)) return [];
        return [
          defineTool({
            name,
            direct: true,
            replay: "safe",
            description:
              (name === "ffgrep"
                ? "Search file contents with FFF; returns path:line: text. Default mode plain (smart case), optional regex or fuzzy."
                : name === "ffind"
                  ? "Fuzzy file path search with FFF."
                  : "Alias of ffind for fuzzy file paths.") +
              " Supply query (or CLI alias pattern). Indexed from the current machine folder. Use rescan after edits if stale. Default limit 30; not exhaustive.",
            parameters: obj({
              query: opt(str({ min: 1, max: 2048 })),
              pattern: opt(str({ min: 1, max: 2048 })),
              limit: opt(int({ min: 1, max: 100 })),
              rescan: opt(bool()),
              ...(name === "ffgrep"
                ? { mode: opt(oneOf("plain", "regex", "fuzzy")) }
                : {}),
            }),
            execute: async (args, api, ctx) => {
              const { query, pattern, ...options } = args;
              if ((!query && !pattern) || (query && pattern))
                throw new Error("Provide exactly one of query or pattern.");
              const env = api.env;
              if (!env)
                throw forbidden("A working machine is required for FFF");
              const authorise = async () => {
                // MachineUploads checks the live Work grant on the exact environment and
                // resolves jail launcher changes even when reusing an existing helper.
                await machines.value.folder(env, ctx);
                const access =
                  nearest.ref.state.value.kind === "live"
                    ? withTicks(nearest.ref, "use")
                    : undefined;
                if (
                  !access ||
                  current !== nearest.thing ||
                  access.disabled.value.includes(flag)
                )
                  throw forbidden("FFF search disabled");
              };
              const text = await pool.value.search(
                env,
                JSON.stringify({
                  ...options,
                  query: query ?? pattern,
                  tool: name,
                }),
                ctx,
                executable,
                starts.value,
                authorise,
              );
              return { output: [{ type: "text", text }] };
            },
          }),
        ];
      });
      return {
        tools,
        ...managedPart(off),
        again: againWhen([use.disabled], (flags) => flags.join(",")),
      };
    });
  });
});
