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
import { type Approval, Design, Jail, messages, type Plan, Refresh } from "./contract.ts";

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
function Make({ blocked, onState }: MakeProps<Approval>) {
	const hold = useHeld(Design, {}, NONE);
	const owner = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(owner);
	const busy = blocked || action.pending || !owner;
	const [path, setPath] = useState("");
	const [listing, list] = useState<{ parent: string; folders: readonly string[] }>();
	const [plan, show] = useState<Plan>();
	const [approved, approve] = useState(false);
	function reset() {
		show(undefined);
		approve(false);
		list(undefined);
	}
	function browse(folder: string) {
		reset();
		return action.run(async (ctx) => {
			if (!owner) return;
			const next = await owner.plain.browse(folder, ctx);
			setPath(next.root);
			list(next);
		});
	}
	useMakeState(onState, (): MakeState<Approval> => {
		const name = plan?.name ?? "";
		if (action.pending || hold.kind === "loading") return { kind: "waiting", name };
		if (!owner) return { kind: "missing", name, line: "Only a Pi owner can create a local jail." };
		if (!plan || !approved)
			return { kind: "missing", name, line: "Review and approve the project permissions first." };
		return { kind: "ready", name, input: { root: plan.root, digest: plan.digest } };
	}, [owner, hold.kind, plan, approved, action.pending]);
	return (
		<Stack gap="medium">
			<Text>Project folder on this device</Text>
			<Input
				aria-label="Project folder"
				value={path}
				disabled={busy}
				placeholder="Absolute path, or browse from home"
				onValueChange={(s: string) => {
					reset();
					setPath(s);
				}}
			/>
			<div style={{ display: "flex", gap: 8 }}>
				<Button disabled={busy} onClick={() => browse(path)}>
					Browse
				</Button>
				<Button
					disabled={busy || !path}
					onClick={() => {
						reset();
						return action.run(async (ctx) => {
							if (owner) show(await owner.plain.inspect(path, ctx));
						});
					}}
				>
					Inspect folder
				</Button>
			</div>
			{listing && (
				<div style={{ maxHeight: 220, overflowY: "auto" }}>
					<Button disabled={busy || path === "/"} onClick={() => browse(listing.parent)}>
						↑ Parent folder
					</Button>
					{listing.folders.map((f) => (
						<div key={f}>
							<Button disabled={busy} onClick={() => browse((path === "/" ? "" : path) + "/" + f)}>
								{f}/
							</Button>
						</div>
					))}
				</div>
			)}
			<ErrorLine text={action.error} />
			{plan && (
				<>
					<Text>Requested access</Text>
					<Review summary={plan.summary} />
					{!plan.hasJail && (
					<>
						<Text>
							No jail.nix found. Add a basic one for this project: name from the folder, common packages, read-only. It takes precedence over any devenv.nix.
						</Text>
						<Button
							disabled={busy}
							onClick={() =>
								action.run(async (ctx) => {
									if (!owner) return;
									approve(false);
									show(await owner.plain.addConfig(plan.root, ctx));
								})
							}
						>
							Add basic jail.nix
						</Button>
					</>
				)}
				<Text>Open /workspace on this machine. Check which machines the project grants to agents.</Text>
					<label>
						<input
							type="checkbox"
							checked={approved}
							disabled={busy}
							onChange={(e) => approve(e.currentTarget.checked)}
						/>{" "}
						I approve this configuration for everyone with access to this machine.
					</label>
				</>
			)}
		</Stack>
	);
}
function Settings({ workspace, thing, readOnly, held }: ThingSettingsProps<typeof Jail>) {
	const summary = useWatch(held.can.inspect?.summary);
	return (
		<Stack gap="medium">
			<Text>Project folder inside the jail: /workspace</Text>
			{summary && <Review summary={summary} />}
			{summary && !readOnly && <RefreshPanel key={thing} machine={thing} summary={summary} />}
			<MachineSettingsExtras machine={thing} readOnly={readOnly} workspace={workspace} />
		</Stack>
	);
}

function RefreshPanel({
	machine,
	summary,
}: {
	machine: ThingSettingsProps<typeof Jail>["thing"];
	summary: string;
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
						{summary.startsWith("Approval: " + review.plan.digest + "\n")
							? "No changes detected. You can still rebuild."
							: "Proposed configuration"}
					</Text>
					<Review summary={review.plan.summary} />
					<Text>
						Applies to everyone using this machine. Finish running work first. Connections will reset and temporary
						files may be lost.
					</Text>
					<Button
						disabled={action.pending}
						onClick={() =>
							action.run(async (ctx) => {
								setReview(undefined);
								await owner.plain.apply({ previous: review.previous, digest: review.plan.digest }, ctx);
								setDone(true);
							})
						}
					>
						Approve and refresh
					</Button>
					<Button disabled={action.pending} onClick={() => setReview(undefined)}>
						Cancel
					</Button>
				</>
			)}
			{done && <Text>Jail refreshed. Workers reconnect on next use.</Text>}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
function Review({ summary }: { summary: string }) {
	const [main, paths] = summary.split("Full read-only closure ");
	const style = { whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "0.85em" } as const;
	return (
		<>
			<pre style={style}>{main}</pre>
			{paths && (
				<details>
					<summary>Full Nix closure</summary>
					<pre style={{ ...style, maxHeight: 240, overflow: "auto" }}>{paths}</pre>
				</details>
			)}
		</>
	);
}
