import assert from "node:assert/strict";
import { test } from "node:test";

import { parseStamp, pick } from "../extensions/routing.ts";

test("headroom beats unknown beats low; ties go to the other provider", () => {
  const rooms = (s: string) => parseStamp(s)!;
  // Codex known near-limit, anthropic unknown (usage endpoint 429): stay on anthropic.
  assert.equal(pick(rooms("openai-codex=low,anthropic=unknown"), "anthropic"), "anthropic");
  assert.equal(pick(rooms("openai-codex=room,anthropic=room"), "anthropic"), "openai-codex");
  assert.equal(pick(rooms("openai-codex=unknown,anthropic=room"), "anthropic"), "anthropic");
  assert.equal(pick(rooms("openai-codex=low,anthropic=low"), "openai-codex"), "anthropic");
  assert.equal(pick(new Map(), "anthropic"), undefined);
});
