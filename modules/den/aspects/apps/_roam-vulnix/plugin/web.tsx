import {
  defineFacet,
  Translations,
  sessionOf,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
  AgentConversation,
  ROOT_MAIN,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  appView,
  AutoAwesomeIcon,
  homePath,
  useLinkHref,
  useMe,
  useHeld,
  useAction,
  useLinks,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import { app } from "./plugin.ts";
import { Dashboard, labels as messages, type Report } from "./contract.ts";
import { Results, promptFor } from "./results.tsx";
const page = app.app("app");
export default defineFacet((_, self) => {
  self.contribute(Translations, messages.translations);
  appView(self, {
    id: page,
    title: messages.message("title"),
    icon: AutoAwesomeIcon,
    component: Page,
    listed: false,
  });
  self.contribute(CodingRailSections, [
    { slot: "header", order: 5, part: app.id("reports"), component: Rail },
  ]);
});
function Rail() {
  const me = useMe(),
    href = useLinkHref();
  return me?.kind === "person" && me.owner ? (
    <a
      style={{ color: "inherit", padding: "8px 12px" }}
      href={href(homePath([], page))}
    >
      Vulnix
    </a>
  ) : null;
}
function Page() {
  const me = useMe();
  return me?.kind === "person" && me.owner ? (
    <Owned />
  ) : (
    <p>Only the Pi owner can open Vulnix.</p>
  );
}
const params = {};
const empty = [] as const;
function Owned() {
  const hold = useHeld(Dashboard, params, empty);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const { run, error, pending } = useAction(held);
  const [data, setData] = useState<Report[]>();
  const [job, setJob] = useState<{ workspace: WorkspaceId; text: string }>();
  const refresh = held?.plain.refresh;
  async function load() {
    if (!refresh) return;
    const r = await run((ctx) => refresh({}, ctx));
    if (r.kind === "done") setData(r.value);
  }
  useEffect(() => {
    void load();
  }, [hold.kind]);
  async function assess() {
    if (!held || !data) return;
    const r = await run((ctx) => held.plain.start({}, ctx));
    if (r.kind === "done")
      setJob({ workspace: r.value, text: promptFor(data) });
  }
  return (
    <main style={{ height: "100%", overflow: "auto" }}>
      <div
        style={{
          maxWidth: 960,
          margin: "auto",
          padding: 20,
          overflowWrap: "anywhere",
        }}
      >
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h1>Vulnix</h1>
          <button
            type="button"
            disabled={!held || pending || !!job}
            onClick={load}
          >
            Refresh
          </button>
        </header>
        {hold.kind === "loading" || (!data && pending) ? (
          <p role="status">Loading reports…</p>
        ) : !held ? (
          <p role="alert">Cannot open reports. Reload this page to retry.</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {data && (
          <Results reports={data} busy={pending || !!job} assess={assess} />
        )}
        {job && <Send {...job} cancel={() => setJob(undefined)} />}
      </div>
    </main>
  );
}
function Send({
  workspace,
  text,
  cancel,
}: {
  workspace: WorkspaceId;
  text: string;
  cancel: () => void;
}) {
  const hold = useHeld(
    AgentConversation,
    { session: sessionOf(workspace), conversation: ROOT_MAIN },
    empty,
  );
  const held = hold.kind === "ready" ? hold.held : undefined;
  const submit = held?.can.send?.submit;
  const { run, error, pending } = useAction(held);
  const links = useLinks();
  const [requestId] = useState(() => crypto.randomUUID());
  async function send() {
    if (!submit) return;
    const r = await run((ctx) =>
      submit({ requestId, parts: [text], whenBusy: "followUp" }, ctx),
    );
    if (r.kind === "done")
      links.open(
        { kind: "workspace", workspace },
        { kind: "app", app: CodingApp },
      );
  }
  useEffect(() => {
    void send();
  }, [hold.kind]);
  if (hold.kind === "loading" || pending || (submit && !error))
    return <p role="status">Starting assessment…</p>;
  return (
    <div role="alert">
      {error ?? "Assessment session unavailable."}{" "}
      {submit && (
        <button type="button" onClick={send}>
          Retry
        </button>
      )}{" "}
      <button type="button" onClick={cancel}>
        Dismiss
      </button>
    </div>
  );
}
