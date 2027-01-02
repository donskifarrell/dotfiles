import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  ComputerIcon,
  ErrorLine,
  thingPage,
  type MakeProps,
  type MakeState,
  type ThingSettingsProps,
  useAction,
  useHeld,
  useMakeState,
  useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { MachineSettingsExtras } from "@earendil-works/pi-roam/v1/web/environments";
import { useState } from "react";
import {
  type Approval,
  type Config,
  Design,
  Jail,
  messages,
  type Plan,
  Refresh,
} from "./contract.js";

export default defineFacet((_host, self) => {
  thingPage(self, Jail, {
    title: messages.message("title"),
    icon: ComputerIcon,
    views: [],
    configuration: true,
    make: { component: Make },
    settings: { component: Settings },
  });
  self.contribute(Translations, messages.translations);
});
const NONE = [] as const;
const row = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  alignItems: "center",
} as const;
const wrap = { minWidth: 0, overflowWrap: "anywhere" } as const;
const section = {
  borderTop: "1px solid color-mix(in srgb, currentColor 18%, transparent)",
  paddingTop: 12,
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: 8,
} as const;
type Listing = { root: string; parent: string; folders: readonly string[] };
type Browse = (path: string, receive: (listing: Listing) => void) => void;
type Mount = Config["mounts"][number];
function Folder({
  path,
  change,
  browse,
  project = false,
  busy,
}: {
  path: string;
  change: (path: string) => void;
  browse: Browse;
  project?: boolean;
  busy: boolean;
}) {
  const [listing, list] = useState<Listing>();
  const label = project ? "Project folder" : "Host folder";
  function open(folder: string) {
    browse(folder, (next) => {
      change(next.root);
      list(next);
    });
  }
  return (
    <>
      <label>
        {label}
        <Input
          aria-label={label}
          value={path}
          disabled={busy}
          placeholder="Absolute path, or browse from home"
          onValueChange={(s: string) => {
            list(undefined);
            change(s);
          }}
        />
      </label>
      <div style={row}>
        <Button
          hierarchy="secondary"
          disabled={busy}
          onClick={() => open(path)}
        >
          {project ? "Browse" : "Browse folders"}
        </Button>
        {listing && (
          <Button
            hierarchy="secondary"
            disabled={busy}
            onClick={() => list(undefined)}
          >
            Close list
          </Button>
        )}
      </div>
      {listing && (
        <div style={{ maxHeight: 190, overflowY: "auto" }}>
          <Button
            hierarchy="tertiary"
            disabled={busy || path === "/"}
            onClick={() => open(listing.parent)}
          >
            ↑ Parent folder
          </Button>
          {listing.folders.map((f) => (
            <div key={f}>
              <Button
                hierarchy="tertiary"
                style={{ maxWidth: "100%" }}
                disabled={busy}
                onClick={() => open((path === "/" ? "" : path) + "/" + f)}
              >
                {f}/
              </Button>
            </div>
          ))}
          {!listing.folders.length && <Text>No subfolders</Text>}
        </div>
      )}
    </>
  );
}
function Toggle({
  label,
  checked,
  change,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 6,
        paddingBlock: 3,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => change(e.currentTarget.checked)}
      />
      {label}
    </label>
  );
}
function Editor({
  initial,
  busy,
  browse,
  review,
}: {
  initial: Plan;
  busy: boolean;
  browse: Browse;
  review: (draft: string, save: boolean) => void;
}) {
  const [cfg, set] = useState<Config>(initial.config);
  const [packages, setPackages] = useState(cfg.packages.join(" "));
  const [mount, edit] = useState<Mount>();
  const [save, setSave] = useState(false);
  const network = cfg.network;
  const update = (patch: Partial<Config>) => set({ ...cfg, ...patch });
  const net = (patch: Partial<Config["network"]>) =>
    update({ network: { ...network, ...patch } });
  const target =
    mount &&
    (mount.target || "/mnt/" + mount.source.split("/").filter(Boolean).pop());
  const missingExit =
    network.internet === "exit-node" && !network.exitNode.trim();
  const missingDevenv = cfg.devenv.enable && !initial.hasDevenv;
  return (
    <fieldset
      disabled={busy}
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
    >
      <Stack gap="medium">
        <strong>
          {initial.hasJail ? "Loaded jail.nix" : "No jail.nix found"}
        </strong>
        <label>
          Name
          <Input
            aria-label="Name"
            value={cfg.name}
            onValueChange={(name: string) => update({ name })}
          />
        </label>
        <div style={section}>
          <strong>Folders</strong>
          <span>{initial.root} → /workspace</span>
          <Toggle
            label="Allow workspace writes"
            checked={!cfg.readOnly}
            change={(on) => update({ readOnly: !on })}
          />
          {cfg.mounts.map((m, i) => (
            <div key={i} style={section}>
              <span>
                {m.source} → {m.target}
              </span>
              <div style={row}>
                <Toggle
                  label={`Allow writes to ${m.target}`}
                  checked={!m.readOnly}
                  change={(on) =>
                    update({
                      mounts: cfg.mounts.map((x) =>
                        x === m ? { ...m, readOnly: !on } : x,
                      ),
                    })
                  }
                />
                <Button
                  hierarchy="secondary"
                  disabled={busy}
                  onClick={() =>
                    update({ mounts: cfg.mounts.filter((x) => x !== m) })
                  }
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
          {mount ? (
            <>
              <Folder
                path={mount.source}
                change={(source) => edit({ ...mount, source })}
                browse={browse}
                busy={busy}
              />
              <label>
                Jail path
                <Input
                  aria-label="Jail path"
                  value={mount.target}
                  placeholder={mount.source ? target : "/mnt/folder"}
                  onValueChange={(value: string) =>
                    edit({ ...mount, target: value })
                  }
                />
              </label>
              <Toggle
                label="Allow folder writes"
                checked={!mount.readOnly}
                change={(on) => edit({ ...mount, readOnly: !on })}
              />
              <div style={row}>
                <Button
                  disabled={busy || !mount.source || !target}
                  onClick={() => {
                    if (target) {
                      update({ mounts: [...cfg.mounts, { ...mount, target }] });
                      edit(undefined);
                    }
                  }}
                >
                  Attach folder
                </Button>
                <Button
                  hierarchy="secondary"
                  disabled={busy}
                  onClick={() => edit(undefined)}
                >
                  Cancel folder
                </Button>
              </div>
            </>
          ) : (
            <div>
              <Button
                hierarchy="secondary"
                disabled={busy}
                onClick={() => edit({ source: "", target: "", readOnly: true })}
              >
                Add folder
              </Button>
            </div>
          )}
        </div>
        <div style={section}>
          <strong>Network</strong>
          <Text>
            HTTP and HTTPS proxy only. Only host routing supports DNS. Use
            numeric addresses for other routes. Named exit nodes are
            unavailable.
          </Text>
          <div style={row}>
            <Toggle
              label="Host services"
              checked={network.host}
              change={(host) => net({ host })}
            />
            <Toggle
              label="Local network"
              checked={network.lan}
              change={(lan) => net({ lan })}
            />
            <Toggle
              label="Tailscale"
              checked={network.tailscale}
              change={(tailscale) => net({ tailscale })}
            />
          </div>
          <label style={row}>
            Internet
            <select
              aria-label="Internet"
              value={network.internet}
              style={{ font: "inherit", padding: 4, maxWidth: "100%" }}
              onChange={(e) =>
                net({ internet: e.currentTarget.value, exitNode: "" })
              }
            >
              {Object.entries(routes).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {network.internet === "exit-node" && (
            <label>
              Exit node
              <Input
                aria-label="Exit node"
                value={network.exitNode}
                placeholder="Required"
                onValueChange={(exitNode: string) => net({ exitNode })}
              />
            </label>
          )}
        </div>
        <div style={section}>
          <strong>Development environment</strong>
          <Toggle
            label="Enable Nix"
            checked={cfg.nix.enable}
            disabled={cfg.devenv.enable}
            change={(enable) => update({ nix: { enable } })}
          />
          {cfg.nix.enable && (
            <Text>
              Reads the entire host store. New builds persist in a private
              project store.
            </Text>
          )}
          <Toggle
            label="Enable devenv"
            checked={cfg.devenv.enable}
            disabled={!initial.hasDevenv && !cfg.devenv.enable}
            change={(enable) =>
              update({
                devenv: { enable },
                nix: { enable: enable || cfg.nix.enable },
              })
            }
          />
          <Text>
            {initial.hasDevenv
              ? "devenv.nix detected. Enabling it requires Nix and runs project hooks inside the jail."
              : "No devenv.nix found."}
          </Text>
          <label>
            Additional packages
            <Input
              aria-label="Additional packages"
              value={packages}
              placeholder="git ripgrep python313Packages.numpy"
              onValueChange={setPackages}
            />
          </label>
          <Text>Separate package names with spaces or commas.</Text>
        </div>
        <div style={section}>
          <Toggle label="Save to jail.nix" checked={save} change={setSave} />
          {!cfg.name.trim() && <Text>Enter a jail name.</Text>}
          {missingExit && (
            <Text>Enter an exit node or change the internet route.</Text>
          )}
          {missingDevenv && (
            <Text>
              Disable devenv or add devenv.nix and inspect the folder again.
            </Text>
          )}
          {mount && <Text>Attach the folder or cancel it before review.</Text>}
          <Button
            disabled={
              busy ||
              !!mount ||
              !cfg.name.trim() ||
              missingExit ||
              missingDevenv
            }
            onClick={() => {
              const next = {
                ...cfg,
                packages: packages.split(/[\s,]+/).filter(Boolean),
              };
              const draft = JSON.stringify(next);
              review(
                !save && draft === JSON.stringify(initial.config) ? "" : draft,
                save,
              );
            }}
          >
            Review permissions
          </Button>
        </div>
      </Stack>
    </fieldset>
  );
}
function Make({ blocked, onState }: MakeProps<Approval>) {
  const hold = useHeld(Design, {}, NONE);
  const owner = hold.kind === "ready" ? hold.held : undefined;
  const action = useAction(owner);
  const busy = blocked || action.pending || !owner;
  const [path, setPath] = useState("");
  const [initial, load] = useState<Plan>();
  const [review, show] = useState<{
    plan: Plan;
    input: Omit<Approval, "overwriteConfirmed">;
  }>();
  const [approved, approve] = useState(false);
  const [replace, confirm] = useState(false);
  function reset() {
    show(undefined);
    approve(false);
    confirm(false);
  }
  const browse: Browse = (folder, receive) => {
    void action.run(async (ctx) => {
      if (owner) receive(await owner.plain.browse(folder, ctx));
    });
  };
  const overwrite = review?.input.save && review.plan.hasJail;
  useMakeState(onState, (): MakeState<Approval> => {
    const name = review?.plan.name ?? initial?.name ?? "";
    if (action.pending || hold.kind === "loading")
      return { kind: "waiting", name };
    if (!owner)
      return {
        kind: "missing",
        name,
        line: "Only a Pi owner can create a local jail.",
      };
    if (!review || !approved || (overwrite && !replace))
      return {
        kind: "missing",
        name,
        line: "Review and approve the project permissions first.",
      };
    return {
      kind: "ready",
      name,
      input: { ...review.input, overwriteConfirmed: replace },
    };
  }, [owner, hold.kind, initial, review, approved, replace, action.pending]);
  return (
    <div style={wrap}>
      {!initial ? (
        <Stack gap="small">
          <Folder
            project
            path={path}
            change={setPath}
            browse={browse}
            busy={busy}
          />
          <Button
            disabled={busy || !path}
            onClick={() =>
              action.run(async (ctx) => {
                if (owner)
                  load(
                    await owner.plain.inspect(
                      { root: path, draft: "", save: false },
                      ctx,
                    ),
                  );
              })
            }
          >
            Inspect folder
          </Button>
        </Stack>
      ) : (
        <>
          <div hidden={!!review}>
            <Stack gap="medium">
              <div>
                <Button
                  hierarchy="secondary"
                  disabled={busy}
                  onClick={() => load(undefined)}
                >
                  Change project folder
                </Button>
              </div>
              <Editor
                initial={initial}
                busy={busy}
                browse={browse}
                review={(draft, save) =>
                  action.run(async (ctx) => {
                    if (!owner) return;
                    const args = { root: initial.root, draft, save };
                    const plan = await owner.plain.inspect(args, ctx);
                    show({ plan, input: { ...args, digest: plan.digest } });
                  })
                }
              />
            </Stack>
          </div>
          {review && (
            <Stack gap="medium">
              <strong>Review permissions</strong>
              <Review plan={review.plan} />
              <div>
                <Button hierarchy="secondary" disabled={busy} onClick={reset}>
                  Edit configuration
                </Button>
              </div>
              {overwrite ? (
                <>
                  <Text>
                    Making this jail replaces the file, including comments and
                    formatting. Check the generated file first.
                  </Text>
                  <Toggle
                    label="Confirm replacement of jail.nix"
                    disabled={busy}
                    checked={replace}
                    change={confirm}
                  />
                </>
              ) : (
                <Text>
                  {review.input.save
                    ? "Make will create jail.nix."
                    : !review.input.draft && review.plan.hasJail
                      ? "Refresh will read jail.nix."
                      : "Roam will keep these settings. Refresh will use them instead of reading jail.nix."}
                </Text>
              )}
              <Toggle
                label="I approve these permissions for everyone with access to this machine."
                checked={approved}
                disabled={busy}
                change={approve}
              />
            </Stack>
          )}
        </>
      )}
      {action.pending && (
        <div role="status">Checking folder and permissions…</div>
      )}
      <ErrorLine text={action.error} />
    </div>
  );
}
const routes: Record<string, string> = {
  none: "Blocked",
  host: "Internet via host routing",
  direct: "Direct (numeric IPs only)",
  "exit-node": "Exit node (unavailable)",
};
function permissions(plan: Plan) {
  const { config: c } = plan;
  const n = c.network;
  const lines = new Map<string, string>();
  const access = (ro: boolean, source: string) =>
    `${ro ? "Read-only" : "Read/write"} · ${source}`;
  lines.set("/workspace", access(c.readOnly, plan.root));
  c.mounts.forEach((m, i) =>
    lines.set(m.target, access(m.readOnly, plan.sources[i] ?? m.source)),
  );
  lines.set(
    "Internet",
    n.internet === "exit-node"
      ? `Exit node: ${n.exitNode}`
      : (routes[n.internet] ?? n.internet),
  );
  lines.set("Host loopback", n.host ? "Allowed" : "Blocked");
  lines.set("Local network", n.lan ? "Allowed" : "Blocked");
  lines.set("Tailscale", n.tailscale ? "Allowed" : "Blocked");
  lines.set(
    "Nix",
    c.nix.enable
      ? "Full host store read access, private persistent builds"
      : "Off",
  );
  lines.set(
    "devenv",
    c.devenv.enable ? "Runs project hooks inside the jail" : "Off",
  );
  lines.set("Packages", c.packages.join(", ") || "No additional packages");
  return lines;
}
function Review({ plan, previous }: { plan: Plan; previous?: Plan }) {
  const before = previous && permissions(previous);
  const lines = permissions(plan);
  const keys = [...new Set([...lines.keys(), ...(before?.keys() ?? [])])];
  const changed = keys.filter((k) => before && lines.get(k) !== before.get(k));
  const render = (key: string) => (
    <div
      key={key}
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 35%) minmax(0, 1fr)",
        gap: 10,
        paddingBlock: 4,
      }}
    >
      <strong>{key}</strong>
      <div>
        {before && changed.includes(key) && (
          <div>Was: {before.get(key) ?? "Not mounted"}</div>
        )}
        {lines.get(key) ?? "Removed"}
      </div>
    </div>
  );
  const details = {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontSize: "0.88em",
    maxHeight: 240,
    overflow: "auto",
  } as const;
  return (
    <div style={{ ...wrap, ...section }}>
      <strong>{plan.name}</strong>
      {plan.config.packages.length > 0 && !plan.config.nix.enable && (
        <Text>
          Making this jail can download or build the selected pinned packages on
          the host.
        </Text>
      )}
      {changed.length ? (
        <>
          <strong>Permission changes</strong>
          <div>{changed.map(render)}</div>
          <details>
            <summary>Unchanged permissions</summary>
            {keys.filter((k) => !changed.includes(k)).map(render)}
          </details>
        </>
      ) : (
        <div>{keys.map(render)}</div>
      )}
      <details>
        <summary>Generated jail.nix</summary>
        <pre style={details}>{plan.generated}</pre>
      </details>
      <details>
        <summary>Technical details</summary>
        <pre style={details}>
          {plan.summary}
          {"\nApproval: "}
          {plan.digest}
        </pre>
      </details>
    </div>
  );
}
function Settings({
  workspace,
  thing,
  readOnly,
  held,
}: ThingSettingsProps<typeof Jail>) {
  const summary = useWatch(held.can.inspect?.summary);
  const saved = summary
    ? (JSON.parse(summary) as { plan: Plan; file: boolean })
    : undefined;
  return (
    <Stack gap="medium">
      {saved && (
        <>
          <Text>
            {saved.file
              ? "Configuration from jail.nix"
              : "Configuration saved in Roam"}
          </Text>
          <Review plan={saved.plan} />
          {!readOnly && (
            <RefreshPanel key={thing} machine={thing} plan={saved.plan} />
          )}
        </>
      )}
      <MachineSettingsExtras
        machine={thing}
        readOnly={readOnly}
        workspace={workspace}
      />
    </Stack>
  );
}
function RefreshPanel({
  machine,
  plan,
}: {
  machine: ThingSettingsProps<typeof Jail>["thing"];
  plan: Plan;
}) {
  const hold = useHeld(Refresh, { machine }, NONE);
  const owner = hold.kind === "ready" ? hold.held : undefined;
  const action = useAction(owner);
  const [review, setReview] = useState<{ plan: Plan; previous: string }>();
  const [done, setDone] = useState(false);
  if (!owner) return null;
  return (
    <Stack gap="small">
      <Button
        disabled={action.pending}
        onClick={() =>
          action.run(async (ctx) => {
            setDone(false);
            setReview(undefined);
            setReview(await owner.plain.preview(ctx));
          })
        }
      >
        Refresh jail
      </Button>
      {review && (
        <>
          <Text>
            {plan.digest === review.plan.digest
              ? "No changes detected. You can still rebuild."
              : "Proposed configuration"}
          </Text>
          <Review plan={review.plan} previous={plan} />
          <Text>
            Finish running work first. Connections will reset for everyone and
            temporary files may be lost.
          </Text>
          <Button
            disabled={action.pending}
            onClick={() =>
              action.run(async (ctx) => {
                await owner.plain.apply(
                  { previous: review.previous, digest: review.plan.digest },
                  ctx,
                );
                setReview(undefined);
                setDone(true);
              })
            }
          >
            Approve and refresh
          </Button>
          <Button
            hierarchy="secondary"
            disabled={action.pending}
            onClick={() => setReview(undefined)}
          >
            Cancel
          </Button>
        </>
      )}
      {done && <Text>Jail refreshed. Workers reconnect on next use.</Text>}
      <ErrorLine text={action.error} />
    </Stack>
  );
}
