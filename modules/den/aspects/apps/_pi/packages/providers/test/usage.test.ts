import assert from "node:assert/strict";
import { test } from "node:test";

import { formatUsage, hasHeadroom, parseAnthropic, parseCodex, parseOpenRouter, spentUntil } from "../src/usage.ts";

const now = Date.parse("2026-12-08T12:00:00Z");
const hour = 3_600_000;

test("anthropic: windows labelled, extra usage ignored, 100% is spent", () => {
  const windows = parseAnthropic(
    {
      five_hour: { utilization: 100, resets_at: new Date(now + hour).toISOString() },
      seven_day: { utilization: 19, resets_at: new Date(now + 40 * hour).toISOString() },
      seven_day_opus: { utilization: 50, resets_at: null },
      extra_usage: { utilization: 100 },
    },
    now,
  )!;
  assert.deepEqual(windows.map((w) => w.name), ["5h", "7d", "7d-opus"]);
  const usage = { provider: "anthropic", ok: true, detail: "ok", windows, observedAt: now };
  assert.deepEqual(spentUntil(usage), { spent: true, resetAt: now + hour });
  assert.equal(hasHeadroom(usage, 90, 600_000, now), false);
  assert.match(formatUsage(usage, now), /5h SPENT ↻\d\d:\d\d · 7d 19%/);
});

test("model-scoped spent window only blocks matching models", () => {
  const windows = parseAnthropic({ five_hour: { utilization: 40 }, seven_day_opus: { utilization: 100 } }, now)!;
  const usage = { provider: "anthropic", ok: true, detail: "ok", windows, observedAt: now };
  assert.equal(spentUntil(usage, "claude-sonnet-5-5").spent, false);
  assert.equal(spentUntil(usage, "claude-opus-5-5").spent, true);
});

test("anthropic: unknown shape is not headroom", () => {
  assert.equal(parseAnthropic({ foo: "bar" }, now), undefined);
  assert.equal(hasHeadroom({ provider: "anthropic", ok: false, detail: "x", windows: [], observedAt: now }), false);
});

test("codex: refusal blamed on the fullest window; seconds labels; relative resets", () => {
  const windows = parseCodex(
    {
      rate_limit: {
        allowed: false,
        primary_window: { used_percent: 12, limit_window_seconds: 18_000, reset_after_seconds: 600 },
        secondary_window: { used_percent: 97, limit_window_seconds: 604_800, reset_at: Math.floor((now + 30 * hour) / 1000) },
      },
    },
    now,
  )!;
  assert.deepEqual(windows.map((w) => [w.name, w.spent]), [["5h", false], ["7d", true]]);
  assert.equal(windows[0]!.resetAt, now + 600_000);
  assert.deepEqual(spentUntil({ provider: "openai-codex", ok: true, detail: "ok", windows, observedAt: now }), {
    spent: true,
    resetAt: now + 30 * hour,
  });
});

test("codex: allowed with room is headroom only while fresh", () => {
  const windows = parseCodex({ rate_limit: { allowed: true, primary_window: { used_percent: 30 } } }, now)!;
  const usage = { provider: "openai-codex", ok: true, detail: "ok", windows, observedAt: now };
  assert.equal(hasHeadroom(usage, 90, 600_000, now), true);
  assert.equal(hasHeadroom(usage, 90, 600_000, now + 3_600_000), false);
});

test("openrouter: no cap = no data", () => {
  assert.equal(parseOpenRouter({ data: { usage: 5, limit: null } }), undefined);
  assert.equal(parseOpenRouter({ data: { usage: 10, limit: 10, limit_remaining: 0 } })![0]!.spent, true);
});
