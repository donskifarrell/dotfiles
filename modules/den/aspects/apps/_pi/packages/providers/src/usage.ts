/**
 * Subscription usage from provider account endpoints. Ported from the old usage-guard
 * (`~/.pi/archive/2026-12-08/agent/lib/usage-sources.ts`).
 *   - anthropic  `api.anthropic.com/api/oauth/usage`: undocumented, OAuth only.
 *   - openai-codex `chatgpt.com/backend-api/wham/usage`: first-party Codex route, not public.
 *   - openrouter `openrouter.ai/api/v1/key`: documented; key spend cap only.
 * Unknown shape -> ok:false. Never invent headroom. Credentials come from Pi's auth
 * resolver and go only to their own provider origin; never logged, returned or stored.
 */

export interface UsageWindow {
  /** Short label: 5h, 7d, 7d-opus, credits. */
  name: string;
  usedPct?: number;
  resetAt?: number;
  /** Provider says this window refuses requests now. */
  spent?: boolean;
}

export interface ProviderUsage {
  provider: string;
  ok: boolean;
  /** Outcome text; no credential material. */
  detail: string;
  windows: UsageWindow[];
  observedAt: number;
}

export type ProviderAuth = { apiKey?: string; headers?: Record<string, string> } | undefined;

export const USAGE_PROVIDERS = ["anthropic", "openai-codex", "openrouter"] as const;

const TIMEOUT_MS = 10_000;
const MAX_RESET_AHEAD_MS = 8 * 86_400_000;

function pct(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined;
}

/** Epoch ms/s, relative seconds or ISO date -> epoch ms. Out-of-range -> undefined. */
export function parseReset(raw: unknown, now = Date.now()): number | undefined {
  let ms: number;
  if (typeof raw === "number") ms = raw > 1e12 ? raw : raw > 1e9 ? raw * 1000 : now + raw * 1000;
  else if (typeof raw === "string" && raw.trim()) {
    const n = Number(raw);
    ms = Number.isFinite(n) ? (parseReset(n, now) ?? Number.NaN) : Date.parse(raw);
  } else return undefined;
  return Number.isNaN(ms) || ms < now - 86_400_000 || ms > now + MAX_RESET_AHEAD_MS ? undefined : ms;
}

function anthropicLabel(name: string): string {
  if (name === "five_hour") return "5h";
  if (name === "seven_day") return "7d";
  return name.replace(/^seven_day_/, "7d-").replace(/^five_hour_/, "5h-");
}

/** `{ five_hour: { utilization, resets_at }, seven_day: {...}, extra_usage: {...} }`. */
export function parseAnthropic(body: unknown, now = Date.now()): UsageWindow[] | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const windows: UsageWindow[] = [];
  for (const [name, raw] of Object.entries(body as Record<string, unknown>)) {
    // extra/overage = paid usage, not a quota window.
    if (name.includes("extra") || name.includes("overage")) continue;
    if (typeof raw !== "object" || raw === null) continue;
    const entry = raw as { utilization?: unknown; resets_at?: unknown };
    const usedPct = pct(entry.utilization);
    if (usedPct === undefined) continue;
    windows.push({ name: anthropicLabel(name), usedPct, resetAt: parseReset(entry.resets_at, now), spent: usedPct >= 100 });
  }
  return windows.length ? windows : undefined;
}

function codexLabel(seconds: unknown, fallback: string): string {
  if (typeof seconds !== "number") return fallback;
  return seconds >= 86_400 ? `${Math.round(seconds / 86_400)}d` : `${Math.round(seconds / 3_600)}h`;
}

/** `{ rate_limit: { allowed, primary_window: { used_percent, reset_at|reset_after_seconds, limit_window_seconds }, secondary_window } }`. */
export function parseCodex(body: unknown, now = Date.now()): UsageWindow[] | undefined {
  const limit = (body as { rate_limit?: Record<string, unknown> } | undefined)?.rate_limit;
  if (typeof limit !== "object" || limit === null || typeof limit.allowed !== "boolean") return undefined;
  const windows: UsageWindow[] = [];
  for (const [key, fallback] of [["primary_window", "5h"], ["secondary_window", "7d"]] as const) {
    const raw = limit[key];
    if (typeof raw !== "object" || raw === null) continue;
    const w = raw as Record<string, unknown>;
    const usedPct = pct(w.used_percent);
    if (usedPct === undefined) continue;
    windows.push({
      name: codexLabel(w.limit_window_seconds, fallback),
      usedPct,
      resetAt: parseReset(w.reset_at ?? w.reset_after_seconds, now),
      spent: usedPct >= 100,
    });
  }
  if (!limit.allowed) {
    // `allowed` is account-wide: blame the fullest window, else add an anonymous spent one.
    const culprit = [...windows].sort((a, b) => (b.usedPct ?? 0) - (a.usedPct ?? 0))[0];
    if (culprit && (culprit.usedPct ?? 0) > 0) culprit.spent = true;
    else windows.push({ name: "codex", spent: true, resetAt: Math.max(0, ...windows.map((w) => w.resetAt ?? 0)) || undefined });
  }
  return windows.length ? windows : undefined;
}

/** `{ data: { usage, limit, limit_remaining } }`; null limit = no cap = nothing to measure. */
export function parseOpenRouter(body: unknown): UsageWindow[] | undefined {
  const data = (body as { data?: Record<string, unknown> } | undefined)?.data;
  if (!data || typeof data.limit !== "number" || data.limit <= 0) return undefined;
  const used = typeof data.usage === "number" ? data.usage : undefined;
  const usedPct = used === undefined ? undefined : Math.min(100, (used / data.limit) * 100);
  const remaining = typeof data.limit_remaining === "number" ? data.limit_remaining : undefined;
  return [{ name: "credits", usedPct, spent: remaining !== undefined && remaining <= 0 }];
}

/** Codex account id: auth header if Pi gives one, else the non-secret JWT claim. */
function codexAccountId(auth: ProviderAuth): string | undefined {
  const header = auth?.headers?.["chatgpt-account-id"];
  if (header) return header;
  try {
    const payload = JSON.parse(Buffer.from(auth!.apiKey!.split(".")[1]!, "base64url").toString("utf8"));
    const id = payload?.["https://api.openai.com/auth"]?.chatgpt_account_id;
    return typeof id === "string" ? id : undefined;
  } catch {
    return undefined;
  }
}

const ENDPOINTS: Record<string, { url: string; parse: (body: unknown, now: number) => UsageWindow[] | undefined }> = {
  anthropic: { url: "https://api.anthropic.com/api/oauth/usage", parse: parseAnthropic },
  "openai-codex": { url: "https://chatgpt.com/backend-api/wham/usage", parse: parseCodex },
  openrouter: { url: "https://openrouter.ai/api/v1/key", parse: (body) => parseOpenRouter(body) },
};

export async function pollUsage(provider: string, auth: ProviderAuth, now = Date.now()): Promise<ProviderUsage> {
  const fail = (detail: string): ProviderUsage => ({ provider, ok: false, detail, windows: [], observedAt: now });
  const endpoint = ENDPOINTS[provider];
  if (!endpoint) return fail("no usage endpoint");
  const key = auth?.apiKey;
  if (!key) return fail("not logged in");
  if (provider === "anthropic" && !key.startsWith("sk-ant-oat")) return fail("API key, not subscription OAuth");
  const headers: Record<string, string> = { authorization: `Bearer ${key}`, accept: "application/json" };
  if (provider === "anthropic") headers["anthropic-beta"] = "oauth-2025-04-20";
  if (provider === "openai-codex") {
    const account = codexAccountId(auth);
    if (account) headers["chatgpt-account-id"] = account;
  }
  try {
    const response = await fetch(endpoint.url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status !== 200) return fail(`HTTP ${response.status}`);
    const windows = endpoint.parse(await response.json().catch(() => undefined), now);
    return windows ? { provider, ok: true, detail: "ok", windows, observedAt: now } : fail("unrecognised response");
  } catch (error) {
    return fail(`request failed: ${(error as Error).message}`);
  }
}

/** Model-scoped window (`7d-opus`) applies only to models whose id contains the scope. */
function appliesTo(window: UsageWindow, model: string | undefined): boolean {
  const scope = /^\d+[hd]-(.+)$/.exec(window.name)?.[1];
  return scope === undefined || model === undefined || model.includes(scope);
}

/** Known spent for `model` -> when the last spent window resets (undefined if no reset given). */
export function spentUntil(usage: ProviderUsage | undefined, model?: string): { spent: boolean; resetAt?: number } {
  const spent = usage?.ok ? usage.windows.filter((w) => w.spent && appliesTo(w, model)) : [];
  if (!spent.length) return { spent: false };
  const resets = spent.map((w) => w.resetAt);
  return { spent: true, resetAt: resets.includes(undefined) ? undefined : Math.max(...(resets as number[])) };
}

/**
 * Fresh, known and below `maxPct` on every window.
 * shortcut: model-scoped windows (7d-opus) count for every model of the provider; upgrade if they block a usable model.
 */
export function hasHeadroom(usage: ProviderUsage | undefined, maxPct = 90, maxAgeMs = 600_000, now = Date.now()): boolean {
  if (!usage?.ok || now - usage.observedAt > maxAgeMs) return false;
  return usage.windows.every((w) => !w.spent && (w.usedPct ?? 100) < maxPct);
}

function clock(ts: number, now: number): string {
  const d = new Date(ts);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return ts - now < 86_400_000 ? hm : `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${hm}`;
}

/** `anthropic: 5h 21% ↻14:00 · 7d 19% ↻Fri 00:00` or `openrouter: unknown (not logged in)`. */
export function formatUsage(usage: ProviderUsage, now = Date.now()): string {
  if (!usage.ok) return `${usage.provider}: unknown (${usage.detail})`;
  const parts = usage.windows.map((w) => {
    const used = w.usedPct === undefined ? "?" : `${Math.round(w.usedPct)}%`;
    const reset = w.resetAt ? ` ↻${clock(w.resetAt, now)}` : "";
    return `${w.name} ${w.spent ? "SPENT" : used}${reset}`;
  });
  const age = Math.round((now - usage.observedAt) / 60_000);
  return `${usage.provider}: ${parts.join(" · ")}${age >= 1 ? ` (${age}m ago)` : ""}`;
}
