import { expect, test } from "bun:test";
import { parse } from "../catalog.ts";
import { defaults, tune } from "../tuning.ts";
function fixture(id: string) {
  const m = parse({ data: [{ id, context_length: 65536 }] }, "local")[0];
  return { m, s: defaults(id, m.contextWindow) };
}
test("effort includes explicit off and xhigh", () => {
  const { m, s } = fixture("glimmer-1.5-30b-q4k");
  const t = tune(m, s);
  expect(t.maxTokens).toBe(16384);
  expect(t.samplingParamsByThinkingLevel?.off).toEqual({
    reasoning_effort: "none",
  });
  expect(t.samplingParamsByThinkingLevel?.xhigh).toEqual({
    reasoning_effort: "xhigh",
  });
});
test("qwen budget and toggle are separate modes", () => {
  const { m, s } = fixture("qwen3.6-35b-a3b");
  s.budgets.high = 3456;
  expect(tune(m, s).samplingParamsByThinkingLevel?.high).toEqual({
    reasoning_budget_tokens: 3456,
    chat_template_kwargs: { enable_thinking: true },
  });
  s.mode = "toggle";
  expect(tune(m, s).samplingParamsByThinkingLevel?.medium).toEqual({
    chat_template_kwargs: { enable_thinking: true },
  });
});
test("pinned model exposes one level", () => {
  const { m, s } = fixture("glimmer-1.5-30b-iq3s");
  s.level = "high";
  const t = tune(m, s);
  expect(t.thinkingLevelMap?.off).toBeNull();
  expect(t.thinkingLevelMap?.medium).toBeNull();
  expect(t.thinkingLevelMap?.high).not.toBeNull();
});
test("sampling keeps zero and omits inherited fields", () => {
  const { m, s } = fixture("other");
  s.sampling.temperature = 0;
  expect(tune(m, s).samplingParams).toEqual({ temperature: 0 });
  expect(tune(m, s).reasoning).toBe(false);
});
