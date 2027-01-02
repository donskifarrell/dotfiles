import type { Model } from "@earendil-works/pi-roam/v1";
export const endpoint = "http://127.0.0.1:8080/v1";
export type Chat = Model<"openai-completions">;
function record(x: unknown): Record<string, unknown> {
  return x && typeof x === "object" ? (x as Record<string, unknown>) : {};
}
export function parse(body: unknown, provider: string): Chat[] {
  const data = record(body).data;
  if (!Array.isArray(data)) throw Error("Missing model list");
  const result = new Map<string, Chat>();
  for (const raw of data) {
    const m = record(raw),
      id = m.id,
      arch = record(m.architecture),
      status = record(m.status);
    if (typeof id !== "string" || !id.trim() || /[\x00-\x1f]/.test(id))
      throw Error("Invalid model id");
    if (
      Array.isArray(arch.output_modalities) &&
      !arch.output_modalities.includes("text")
    )
      continue;
    const args = Array.isArray(status.args) ? status.args : [];
    const idx = args.findIndex((a) => a === "--ctx-size" || a === "-c");
    const preset =
      typeof status.preset === "string"
        ? /^\s*ctx-size\s*=\s*(\d+)/m.exec(status.preset)?.[1]
        : undefined;
    const contextWindow =
      [
        idx >= 0 ? args[idx + 1] : undefined,
        preset,
        m.context_length,
        record(m.meta).n_ctx,
        record(m.meta).n_ctx_train,
      ]
        .map(Number)
        .find((n) => Number.isSafeInteger(n) && n > 0) ?? 8192;
    result.set(id, {
      id,
      name: id,
      provider,
      api: "openai-completions",
      baseUrl: endpoint,
      input:
        Array.isArray(arch.input_modalities) &&
        arch.input_modalities.includes("image")
          ? ["text", "image"]
          : ["text"],
      contextWindow,
      maxTokens: Math.min(8192, Math.ceil(contextWindow / 2)),
      reasoning: false,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      compat: {
        supportsStore: false,
        supportsDeveloperRole: false,
        supportsReasoningEffort: false,
        maxTokensField: "max_tokens",
      },
    });
  }
  return [...result.values()];
}
export async function discover(
  provider: string,
  life?: AbortSignal,
): Promise<Chat[]> {
  const timeout = AbortSignal.timeout(5000);
  const response = await fetch(endpoint + "/models", {
    redirect: "error",
    signal: life ? AbortSignal.any([life, timeout]) : timeout,
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return parse(await response.json(), provider);
}
