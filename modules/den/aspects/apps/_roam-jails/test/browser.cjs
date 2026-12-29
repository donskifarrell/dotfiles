// Run against a temporary server and isolated browser profile, without a model.
const { chromium } = require("playwright");
const { readFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
	const url = new URL(readFileSync(process.argv[2], "utf8").match(/http:\/\/127\.0\.0\.1:\d+\S*/)[0]);
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, chromiumSandbox: true });
	try {
		const p = await browser.newPage();
		p.setDefaultTimeout(12000);
		const click = async (name) => p.getByText(name, { exact: true }).last().click();
		const newMenu = async () => {
			await p.goto(url.origin + "/?app=pi.coding.app");
			await p.getByRole("button", { name: "More to make" }).click();
		};
		await p.goto(url.href);
		await p.getByRole("banner").waitFor();
		await newMenu();
		await click("New thing…");
		await click("Machines");
		await click("Local jail");
		await p.getByLabel("Project folder").fill(process.argv[3]);
		await click("Browse");
		await p.getByText("↑ Parent folder").waitFor();
		await click("Inspect folder");
		await p
			.getByText(/READ ONLY/)
			.first()
			.waitFor();
		assert.ok(await p.getByRole("button", { name: "Make", exact: true }).isDisabled());
		await p.getByRole("checkbox").check();
		await click("Make");
		await click("Refresh jail");
		await p.getByText(/No changes detected/).waitFor();
		await click("Cancel");
		const config = process.argv[3] + "/jail.nix";
		writeFileSync(config, readFileSync(config, "utf8").replace("readOnly = true", "readOnly = false"));
		await click("Refresh jail");
		await p.getByText(/Proposed configuration/).waitFor();
		await p.getByText(/READ\/WRITE/).waitFor();
		await click("Approve and refresh");
		await p.getByText(/Jail refreshed/).waitFor();
		await newMenu();
		await click("New project…");
		await click("Choose");
		await click("Sample");
		await p.getByText("/home/agent", { exact: true }).waitFor();
		await p.getByRole("combobox").fill("/workspace/");
		await p.getByRole("option", { name: "Use /workspace/" }).click();
		await p.getByRole("button", { name: "/workspace · Sample" }).waitFor();
		if (process.env.TEST_MACHINE_POLICY === "1") {
			await click("Make");
			const change = p.getByRole("button", { name: "Change folder" });
			await change.waitFor();
			const projectUrl = p.url();
			await change.click();
			await p.getByRole("option", { name: /Home .*agent/ }).waitFor();
			const device = p.getByRole("option", { name: "This device" });
			assert.equal(await device.count(), 0);
			await p.keyboard.press("Escape");
			await p.getByRole("button", { name: "Actions for Project" }).click();
			await p.getByRole("menuitem", { name: "Settings" }).click();
			await p.getByRole("button", { name: /Disabled here/ }).click();
			await p.getByRole("button", { name: /Enable: This device/ }).click();
			await p.getByRole("button", { name: "Machines 2" }).waitFor();
			await p.goto(projectUrl);
			await change.click();
			await device.waitFor();
			console.log("PASS: selected machine only, explicit Enable survives reload");
		}
		if (process.argv[4]) {
			await newMenu();
			await click("New thing…");
			await click("Machines");
			await click("Local jail");
			await p.getByLabel("Project folder").fill(process.argv[4]);
			await click("Inspect folder");
			await p.getByText(/No jail\.nix found/).waitFor();
			await p.getByRole("button", { name: "Add basic jail.nix" }).click();
			await p.getByText(/jail\.nix \(overrides devenv\.nix\)/).waitFor();
			assert.ok(await p.getByRole("button", { name: "Make", exact: true }).isDisabled());
			await p.getByRole("checkbox").check();
			await click("Make");
			await click("Refresh jail");
			await p.getByText(/No changes detected/).waitFor();
			await click("Cancel");
			console.log("PASS: add basic jail.nix, re-inspect, make");
		}
		console.log("PASS: make, approval, refresh, jail connection, project picker");
	} finally {
		await browser.close();
	}
})();
