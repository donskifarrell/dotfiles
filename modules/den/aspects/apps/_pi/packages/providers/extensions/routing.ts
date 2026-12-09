import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

import { hasHeadroom, pollUsage } from "../src/usage.ts";

/**
 * Virtual models that pick a provider per subagent run:
 *   route/standard -> settings routing.standard (ui-designer, adversary)
 *   route/cheap    -> settings routing.cheap    (scout)
 * Each map: `provider` -> `provider/model`. Rank (logged-in only): headroom > unknown > known low;
 * on a tie, another provider than the requester wins (independent review, spreads quota).
 * The parent stamps its provider (here) and its cached usage state (autoresume.ts) into the env on each
 * `subagent` call; the child inherits the env and reads it once at load. Without the stamp the child polls.
 */
export const REQUESTER_ENV = "PI_REQUESTER_PROVIDER";
export const HEADROOM_ENV = "PI_PROVIDER_HEADROOM"; // written by autoresume.ts
const requester = process.env[REQUESTER_ENV];
const stampedHeadroom = process.env[HEADROOM_ENV];

type RoutingSettings = { routing?: Record<string, Record<string, string>> };

async function loggedIn(ctx: ExtensionContext, provider: string): Promise<{ apiKey?: string } | undefined> {
  const auth = (await ctx.modelRegistry.getProviderAuth(provider).catch(() => undefined))?.auth as
    | { apiKey?: string }
    | undefined;
  return auth?.apiKey ? auth : undefined;
}

type Room = "room" | "unknown" | "low";
const RANK: Record<Room, number> = { room: 0, unknown: 1, low: 2 };

/** `anthropic=room,openai-codex=low` -> map. */
export function parseStamp(stamp: string | undefined): Map<string, Room> | undefined {
  if (stamp === undefined) return undefined;
  const pairs = stamp.split(",").map((p) => p.split("=") as [string, Room]);
  return new Map(pairs.filter(([, room]) => room in RANK));
}

/** Best provider by RANK, then non-requester first. Undefined when none is logged in. */
export function pick(rooms: Map<string, Room>, requesterProvider: string | undefined): string | undefined {
  return [...rooms.entries()].sort(
    ([a, ra], [b, rb]) => RANK[ra] - RANK[rb] || Number(a === requesterProvider) - Number(b === requesterProvider),
  )[0]?.[0];
}

async function choose(ctx: ExtensionContext, providers: string[]): Promise<string | undefined> {
  const stamped = parseStamp(stampedHeadroom);
  const rooms = new Map<string, Room>();
  for (const provider of providers) {
    const auth = await loggedIn(ctx, provider);
    if (!auth) continue;
    if (stamped) rooms.set(provider, stamped.get(provider) ?? "unknown");
    else {
      const usage = await pollUsage(provider, auth);
      rooms.set(provider, !usage.ok ? "unknown" : hasHeadroom(usage) ? "room" : "low");
    }
  }
  return pick(rooms, requester);
}

export default function routing(pi: ExtensionAPI): void {
  pi.on("tool_call", (event, ctx) => {
    if (event.toolName === "subagent" && ctx.model) process.env[REQUESTER_ENV] = ctx.model.provider;
  });

  for (const id of ["standard", "cheap"]) {
    pi.registerVirtualModel({
      provider: "route",
      id,
      name: `Route: ${id} model of the provider with headroom`,
      thinkingLevels: ["low", "medium", "high"],
      async route(request, ctx) {
        // Tool follow-ups and retries stay on the routed model (prompt cache, thinking signatures).
        const sticky = request.failed ?? request.previous;
        if (request.reason !== "user" && sticky) {
          return { model: sticky.model, thinkingLevel: sticky.thinkingLevel ?? request.thinkingLevel };
        }
        const map = (pi.getSettings() as unknown as RoutingSettings).routing?.[id] ?? {};
        const chosen = await choose(ctx, Object.keys(map));
        const spec = chosen ? map[chosen] : undefined;
        const slash = spec?.indexOf("/") ?? -1;
        const model = spec && slash > 0 ? ctx.modelRegistry.find(spec.slice(0, slash), spec.slice(slash + 1)) : undefined;
        if (!model) throw new Error(`route/${id}: no model for ${chosen ?? "any provider"} (settings routing.${id})`);
        return { model, thinkingLevel: request.thinkingLevel };
      },
    });
  }
}
