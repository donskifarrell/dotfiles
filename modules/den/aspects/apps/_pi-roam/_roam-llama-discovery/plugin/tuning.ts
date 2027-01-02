import type { Chat } from "./catalog.js";
import type { Settings } from "./contract.js";
export const levels = [
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;
export const knobs = {
  temperature: ["Temperature", 0, 5],
  top_p: ["Top P", 0, 1],
  top_k: ["Top K", 0, 10000],
  min_p: ["Min P", 0, 1],
  repeat_penalty: ["Repeat penalty", 0, 5],
} as const;
export function defaults(id: string, ctx: number): Settings {
  const glimmer = ["glimmer-1.5-30b-q4k", "glimmer-1.5-30b-iq3s"].includes(id);
  const qwen = id === "qwen3.6-35b-a3b";
  return {
    id,
    mode: glimmer ? "effort" : qwen ? "budget" : "server",
    level: "session",
    maxTokens: Math.min(
      glimmer ? 16384 : id === "llama-3.1-8b" ? 4096 : 8192,
      Math.max(1, Math.floor(ctx / 2)),
    ),
    budgets: {
      minimal: 512,
      low: 1024,
      medium: 2048,
      high: 4096,
      xhigh: 5120,
      max: 6144,
    },
    sampling: {},
  };
}
export function tune(m: Chat, s: Settings): Chat {
  const mode = s.mode;
  const enabled = mode !== "server" && mode !== "off";
  const maxTokens = Math.min(s.maxTokens, m.contextWindow);
  const perLevel: Chat["samplingParamsByThinkingLevel"] = {};
  const map: NonNullable<Chat["thinkingLevelMap"]> = {};
  const active = ["off", ...levels] as const;
  for (const level of active) {
    const offered =
      s.level !== "session"
        ? level === s.level
        : level === "off" ||
          (mode === "toggle"
            ? level === "medium"
            : mode === "effort"
              ? level !== "max"
              : true);
    if (!offered) map[level] = null;
    else if (level === "xhigh" || level === "max") map[level] = level;
    if (enabled) {
      perLevel[level] =
        mode === "effort"
          ? { reasoning_effort: level === "off" ? "none" : level }
          : {
              chat_template_kwargs: { enable_thinking: level !== "off" },
              ...(mode === "budget" && level !== "off"
                ? {
                    reasoning_budget_tokens: Math.min(
                      s.budgets[level],
                      Math.max(0, maxTokens - 1),
                    ),
                  }
                : {}),
            };
    }
  }
  const samplingParams: Record<string, unknown> = {};
  for (const key of Object.keys(knobs) as (keyof typeof knobs)[])
    if (s.sampling[key] !== undefined) samplingParams[key] = s.sampling[key];
  if (mode === "off") samplingParams.reasoning_effort = "none";
  return {
    ...m,
    maxTokens,
    reasoning: enabled,
    samplingParams,
    ...(enabled
      ? { thinkingLevelMap: map, samplingParamsByThinkingLevel: perLevel }
      : {}),
  };
}
