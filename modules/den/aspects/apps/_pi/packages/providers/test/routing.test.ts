import assert from "node:assert/strict";
import { test } from "node:test";

import routing, { parseStamp, pick } from "../extensions/routing.ts";

test("headroom beats unknown beats low; ties go to the other provider", () => {
  const rooms = (s: string) => parseStamp(s)!;
  // Codex known near-limit, anthropic unknown (usage endpoint 429): stay on anthropic.
  assert.equal(pick(rooms("openai-codex=low,anthropic=unknown"), "anthropic"), "anthropic");
  assert.equal(pick(rooms("openai-codex=room,anthropic=room"), "anthropic"), "openai-codex");
  assert.equal(pick(rooms("openai-codex=unknown,anthropic=room"), "anthropic"), "anthropic");
  assert.equal(pick(rooms("openai-codex=low,anthropic=low"), "openai-codex"), "anthropic");
  assert.equal(pick(new Map(), "anthropic"), undefined);
});

test("frontier prefers cloud, permits only IQ3_S locally and rejects stale retries", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ five_hour: { utilization: 20 } }));
  let route;
  routing({
    on() {},
    registerVirtualModel(definition) {
      if (definition.id === "frontier") route = definition.route;
    },
  } as Parameters<typeof routing>[0]);
  const models = new Set(["claude-opus-5-5", "glimmer-1.5-30b-iq3s", "glimmer-1.5-30b-q4k", "qwen3.6-35b-a3b"]);
  const modelRegistry = {
    find: (provider: string, id: string) => models.has(id) ? { provider, id } : undefined,
    getProviderAuth: async () => ({ auth: { apiKey: "fixture" } }),
  };
  const run = (request = { reason: "user" }) => route(request, { modelRegistry });
  assert.equal((await run()).model.id, "claude-opus-5-5");
  models.delete("claude-opus-5-5");
  assert.equal((await run()).model.id, "glimmer-1.5-30b-iq3s");
  models.delete("glimmer-1.5-30b-iq3s");
  await assert.rejects(run(), /no frontier model/);
  for (const id of models) {
    const retry = { reason: "retry", failed: { model: { provider: "abhaile-llama", id } } };
    await assert.rejects(run(retry), /disallowed previous model/);
  }
});
