import {
  defineFacet,
  withAbortSignal,
  type PersonId,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import {
  INPUT_ENTRY,
  type ConversationKey,
} from "@earendil-works/pi-roam/v1/harness";
import {
  AgentConversation,
  ChatEntry,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  useAction,
  useHeld,
  useMe,
  useComponent,
} from "@earendil-works/pi-roam/v1/web";
import {
  composerPart,
  type ComposerButtonProps,
  TranscriptEntryLink,
} from "@earendil-works/pi-roam/v1/web/transcript";
import type { EntryId } from "@earendil-works/pi-durable";
import { useEffect, useRef, useState } from "react";
import { app } from "./plugin.ts";
import { own, previous } from "./history.ts";
export default defineFacet((_, self) =>
  composerPart(self, {
    slot: "below",
    part: app.id("history"),
    component: History,
  }),
);
function History({ where: { session, conversation } }: ComposerButtonProps) {
  const me = useMe(),
    link = useComponent(TranscriptEntryLink);
  return link && session && conversation && me?.kind === "person" ? (
    <Arrows
      key={`${session}/${conversation}/${me.person}`}
      session={session}
      conversation={conversation}
      person={me.person}
    />
  ) : null;
}
const view = ["view"] as const;
function Arrows({
  session,
  conversation,
  person,
}: {
  session: SessionId;
  conversation: ConversationKey;
  person: PersonId;
}) {
  const hold = useHeld(AgentConversation, { session, conversation }, view);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const entries =
    (held?.data.view as { entries?: { id: EntryId }[] } | undefined)?.entries ??
    [];
  const select = (items: unknown[]) =>
    own(items, person, [INPUT_ENTRY, ChatEntry.kind]);
  const visible = select(entries).at(-1);
  const [anchor, setAnchor] = useState<EntryId>();
  const [seen, setSeen] = useState<EntryId>();
  useEffect(() => {
    if (entries.length && !anchor) setAnchor(entries[0].id);
    if (visible && (!seen || visible > seen)) setSeen(visible);
  }, [entries, anchor, visible, seen]);
  const latest = visible ?? seen;
  const [trail, setTrail] = useState<EntryId[]>([]);
  const [index, setIndex] = useState(-1);
  const [extra, setExtra] = useState<{
    before: number;
    id?: EntryId;
    failed?: boolean;
  }>();
  const current = trail[index];
  const known = current === undefined ? latest : trail[index + 1];
  const before = current ?? anchor ?? 1;
  const read = held?.can.read;
  const { overlap } = useAction(held);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!read || known || before <= 1) return;
    const abort = new AbortController();
    void overlap((ctx) =>
      previous(before, select, (end) =>
        read.entries(
          { maxEntry: end, order: "descending", limit: 100 },
          withAbortSignal(abort.signal, ctx),
        ),
      ),
    ).then((r) => {
      if (!abort.signal.aborted)
        setExtra(
          r.kind === "done"
            ? { before, id: r.value }
            : { before, failed: true },
        );
    });
    return () => {
      abort.abort();
    };
  }, [read, known, before, person, retry, overlap]);
  useEffect(() => {
    if (latest && latest > (trail[0] ?? Infinity)) {
      setTrail([]);
      setIndex(-1);
    }
  }, [latest, trail]);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        !e.altKey ||
        !e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        !["ArrowUp", "ArrowDown"].includes(e.key)
      )
        return;
      const a = ref.current?.querySelector<HTMLAnchorElement>(
        `a[data-direction="${e.key}"]`,
      );
      if (a && a.getClientRects().length) {
        e.preventDefault();
        a.click();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const back = known ?? (extra?.before === before ? extra.id : undefined);
  function arrow(id: EntryId | undefined, step: number) {
    const up = step === 1,
      label = up ? "Previous message of mine" : "Next message of mine";
    const glyph = up ? "↑" : "↓";
    const style = {
      display: "inline-grid",
      placeItems: "center",
      minWidth: 40,
      minHeight: 40,
      fontSize: 20,
      color: "inherit",
      textDecoration: "none",
    };
    if (!id)
      return (
        <button
          type="button"
          disabled
          aria-label={label}
          style={{ ...style, opacity: 0.45 }}
        >
          {glyph}
        </button>
      );
    return (
      <TranscriptEntryLink
        session={session}
        conversation={conversation}
        entry={id}
      >
        {(href) => (
          <a
            href={href}
            data-pi-roam-reactivate=""
            data-direction={up ? "ArrowUp" : "ArrowDown"}
            title={`${label} (Alt+Shift+${glyph})`}
            aria-label={label}
            style={style}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              if (!known && up) setTrail([...trail, id]);
              else if (index === -1) setTrail([id]);
              setIndex(index + step);
            }}
          >
            {glyph}
          </a>
        )}
      </TranscriptEntryLink>
    );
  }
  const failed = !known && extra?.before === before && extra.failed;
  return back || index > 0 || failed || current ? (
    <span
      ref={ref}
      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
    >
      My messages {arrow(back, 1)}
      {arrow(trail[index - 1], -1)}
      {failed && (
        <button type="button" onClick={() => setRetry(retry + 1)}>
          Retry
        </button>
      )}
      {current && (
        <button
          type="button"
          onClick={() => {
            setIndex(-1);
            setTrail([]);
          }}
        >
          Reset
        </button>
      )}
    </span>
  ) : null;
}
