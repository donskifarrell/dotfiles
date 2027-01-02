import { expect, test } from "bun:test";
import { parse } from "../catalog.ts";
const read = (data: unknown[]) => parse({ data }, "test");
test("router presets, including unloaded models", () => {
  const [m] = read([
    {
      id: "q",
      architecture: { input_modalities: ["text", "image"] },
      status: { value: "unloaded", preset: "[q]\nctx-size = 65536\n" },
    },
  ]);
  expect(m.contextWindow).toBe(65536);
  expect(m.input).toEqual(["text", "image"]);
});
test("runtime context wins over training context", () => {
  expect(
    read([
      {
        id: "a",
        status: { args: ["--ctx-size", "16384"] },
        meta: { n_ctx_train: 131072 },
      },
    ])[0].contextWindow,
  ).toBe(16384);
});
test("snapshot replaces removed models and deduplicates ids", () => {
  expect(
    read([{ id: "a" }, { id: "a" }, { id: "b" }]).map((m) => m.id),
  ).toEqual(["a", "b"]);
  expect(read([{ id: "b" }]).map((m) => m.id)).toEqual(["b"]);
  expect(read([])).toEqual([]);
});
test("invalid response is not a successful empty catalog", () => {
  expect(() => parse({ error: "offline" }, "test")).toThrow();
  expect(() => read([{ id: "a" }, {}])).toThrow();
});
