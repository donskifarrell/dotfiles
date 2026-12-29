// Run against a temporary server and isolated browser profile, without a model.
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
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
		await p.getByText(/Configuration is pinned/).waitFor();
		await newMenu();
		await click("New project…");
		await click("Choose");
		await click("Sample");
		await p.getByText("/home/agent", { exact: true }).waitFor();
		await p.getByRole("combobox").fill("/workspace/");
		await p.getByRole("option", { name: "Use /workspace/" }).click();
		await p.getByRole("button", { name: "/workspace · Sample" }).waitFor();
		console.log("PASS: make, approval, jail connection, project picker");
	} finally {
		await browser.close();
	}
})();
