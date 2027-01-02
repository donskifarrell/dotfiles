import {
  obj,
  bool,
  admin,
  arr,
  int,
  num,
  opt,
  oneOf,
  str,
  union,
  nul,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { discovery } from "./plugin.js";
export const name = "llama.cpp (auto)";
export const provider = "df-llama-local";
export const messages = discovery.messages({
  en: {
    title: name,
    tune: "Edit model settings",
    offline:
      "Cannot refresh from local llama.cpp. Keeping the last successful list and retrying every minute.",
  },
});
const LocalV2 = discovery.thing("models", {
  implements: ModelProvider,
  version: 2,
  ticks: {},
  input: obj({}),
  state: { offline: bool() },
  seed: { name, input: {} },
});
const budget = int({ min: 1, max: 10000000 });
export const SettingsSchema = obj({
  id: str({ min: 1 }),
  mode: oneOf("server", "off", "effort", "toggle", "budget"),
  level: oneOf(
    "session",
    "off",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
  ),
  maxTokens: budget,
  budgets: obj({
    minimal: budget,
    low: budget,
    medium: budget,
    high: budget,
    xhigh: budget,
    max: budget,
  }),
  sampling: obj({
    temperature: opt(num({ min: 0, max: 5 })),
    top_p: opt(num({ min: 0, max: 1 })),
    top_k: opt(int({ min: 0, max: 10000 })),
    min_p: opt(num({ min: 0, max: 1 })),
    repeat_penalty: opt(num({ min: 0, max: 5 })),
  }),
});
export type Settings = Static<typeof SettingsSchema>;
export const Profiles = arr(SettingsSchema);
export const Local = LocalV2.evolve(
  (e) =>
    e
      .addState("profiles", Profiles)
      .addMethod(
        "saveProfile",
        obj({ id: str(), settings: union([SettingsSchema, nul()]) }),
        nul(),
      )
      .addTick("tune", {
        label: messages.message("tune"),
        gives: ["saveProfile"],
      }),
  { for: { tune: "people" }, atLeast: { tune: admin } },
);
