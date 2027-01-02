import { defineFacet } from "@earendil-works/pi-roam/v1";
import { openAICompletionsApi } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { Local, name, provider } from "./contract.js";
export default defineFacet((_host, self) => {
  thingHarness(self, Local);
  self.contribute(ModelProviderCode, [
    {
      kind: Local.name,
      load: async () => {
        const api = openAICompletionsApi();
        return {
          id: provider,
          name,
          auth: { apiKey: { name: "Local", resolve: async () => undefined } },
          chatApis: ["openai-completions"],
          getModels: () => [],
          stream: (m, c, o) => api.stream(m, c, o),
          streamSimple: (m, c, o) => api.streamSimple(m, c, o),
        };
      },
    },
  ]);
});
