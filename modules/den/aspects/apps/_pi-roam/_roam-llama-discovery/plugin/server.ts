import {
  bool,
  ThingId,
  type IdOf,
  defineFacet,
  epochNow,
  invalid,
  method,
  obj,
  unknown,
  type JsonValue,
} from "@earendil-works/pi-roam/v1";
import {
  DEFAULT_PROMPT_CACHE,
  ModelId,
  ModelsRefreshedAt,
  PromptCache,
  type ProviderTypeId,
  type ModelProviderInfo,
} from "@earendil-works/pi-roam/v1/providers";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import {
  ModelDefinitions,
  modelDefinition,
  modelInfo,
  ModelRows,
  modelRows,
  setPromptCache,
} from "@earendil-works/pi-roam/v1/server/providers";
import { defaults, tune } from "./tuning.js";
import { Profiles, Local, name, provider } from "./contract.js";
import { discovery } from "./plugin.js";
import { discover, type Chat } from "./catalog.js";

const cache = discovery.thingValue(Local, "prompt-cache", {
  version: 1,
  schema: PromptCache,
  empty: DEFAULT_PROMPT_CACHE,
});
const prefs = discovery.thingValue(Local, "settings", {
  version: 1,
  schema: Profiles,
  empty: [],
});
const Catalog = discovery.local("tuned-catalog", {
  version: 1,
  params: { thing: ThingId },
  members: {
    rows: ModelRows,
    offline: bool(),
    at: ModelsRefreshedAt,
    refresh: method(obj({})),
    definition: method(obj({ model: ModelId }), unknown()),
  },
});
export default defineFacet((host, facet) => {
  facet.contribute(ModelDefinitions, [
    {
      kind: Local.name,
      definition: async (_id, model, ctx) => {
        const catalog = await ctx.get(Catalog, { thing: _id });
        return ((await catalog.definition({ model }, ctx)) ?? undefined) as
          | JsonValue
          | undefined;
      },
    },
  ]);
  host.serve(Catalog, ({ thing }, self) => {
    const models = self.writable<Chat[]>([]);
    const profiles = prefs.at(self, thing as IdOf<typeof Local>);
    const apply = (m: Chat, overrides: typeof profiles.value.value) =>
      tune(
        m,
        overrides.find((p) => p.id === m.id) ?? defaults(m.id, m.contextWindow),
      );
    const offline = self.writable(false);
    const at = self.writable<ModelsRefreshedAt>({ kind: "never" });
    const life = new AbortController();
    self.on(profiles.value, async () => {
      if (at.value.kind === "refreshed")
        at.set({ kind: "refreshed", at: epochNow() });
    });
    let pending: Promise<void> | undefined;
    async function update() {
      try {
        const next = await discover(provider, life.signal);
        if (life.signal.aborted) return;
        models.set(next);
        at.set({ kind: "refreshed", at: epochNow() });
        offline.set(false);
      } catch {
        if (!life.signal.aborted) offline.set(true);
      }
    }
    const refresh = () =>
      (pending ??= update().finally(() => {
        pending = undefined;
      }));
    self.open(
      async () => {
        await refresh();
        return setInterval(() => void refresh(), 60000);
      },
      (timer) => {
        clearInterval(timer);
        life.abort();
      },
    );
    return {
      offline: self.derive([offline], ([x]) => x),
      at: self.derive([at], ([x]) => x),
      refresh: async () => {
        await refresh();
        return null;
      },
      rows: modelRows(
        self,
        self.derive([models, profiles.value], ([list, overrides]) =>
          list.map((m) => modelInfo(apply(m, overrides))),
        ),
      ),
      definition: async ({ model }) => {
        const found = models.value.find((m) => m.id === model);
        return found
          ? modelDefinition(apply(found, profiles.value.value))
          : null;
      },
    };
  });
  thingServer(host, Local, {
    values: [cache, prefs],
    implement: ({ thing, self }) => {
      const catalog = self.get(Catalog, { thing }),
        settings = prefs.at(self, thing),
        prompt = cache.at(self, thing);
      return {
        profiles: settings.value,
        saveProfile: async ({ id, settings: next }, ctx) => {
          if (next) {
            const model = (await catalog.definition(
              { model: id as ModelId },
              ctx,
            )) as Chat | null;
            if (
              !model ||
              id !== next.id ||
              next.maxTokens > model.contextWindow
            )
              throw invalid("args", "Check model ID and output limit");
            if (
              next.mode === "budget" &&
              Object.values(next.budgets).some((b) => b >= next.maxTokens)
            )
              throw invalid("args", "Budgets must leave room for an answer");
          }
          await settings.update(
            (old) => [
              ...old.filter((s) => s.id !== id),
              ...(next ? [next] : []),
            ],
            ctx,
          );
          return null;
        },
        info: self.derive(
          [],
          (): ModelProviderInfo => ({
            providerType: provider as ProviderTypeId,
            providerName: name,
            method: "api_key",
            status: "signedIn",
            catalog: { kind: "listed" },
          }),
        ),
        models: self.list("models", catalog.rows).value,
        offline: self.derive([catalog.offline], ([x]) => x),
        modelsRefreshedAt: self.derive([catalog.at], ([x]) => x),
        refreshModels: async (_args, ctx) => {
          await catalog.refresh({}, ctx);
          return null;
        },
        authorize: async () => ({
          auth: { apiKey: "local" },
          source: "llama.cpp",
        }),
        signInAgain: async () => {
          throw invalid("args", "Local llama.cpp does not use sign-in");
        },
        promptCache: prompt.value,
        setPromptCache: (change, ctx) => setPromptCache(prompt, change, ctx),
      };
    },
  });
});
