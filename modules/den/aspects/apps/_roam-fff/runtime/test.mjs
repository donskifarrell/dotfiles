// node test.mjs /nix/store/.../bin/roam-fff
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";

const bin = process.argv[2];
const home = mkdtempSync(join(tmpdir(), "roam-fff-test-"));
const cwd = join(home, "project");
const env = { HOME: home, NODE_OPTIONS: "--require ./must-not-load.cjs", NODE_PATH: cwd, PATH: cwd };
const grep = { tool: "ffgrep", query: "hello" };
let child;
try {
  mkdirSync(cwd);
  writeFileSync(join(cwd, "alpha.txt"), "first\nhello 😀\n");
  writeFileSync(join(home, "outside.txt"), "external_unique");
  symlinkSync(join(home, "outside.txt"), join(cwd, "escape.txt"));
  writeFileSync(join(cwd, "large.txt"), ("wide" + "😀".repeat(200) + "\n").repeat(100));
  for (const dir of ["/", home]) {
    const denied = execFileSync(bin, [], {
      cwd: dir,
      env,
      input: JSON.stringify(grep) + "\n",
      timeout: 5000,
    });
    assert.match(JSON.parse(denied).error, /root or home/);
  }
  child = spawn(bin, [], { cwd, env, stdio: ["pipe", "pipe", "inherit"] });
  const timer = setTimeout(() => child.kill("SIGKILL"), 15000).unref();
  const output = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function ask(input) {
    child.stdin.write((typeof input === "string" ? input : JSON.stringify(input)) + "\n");
    const response = JSON.parse((await output.next()).value);
    assert.ok(Buffer.byteLength(response.text ?? response.error) <= 32768);
    return response;
  }
  for (const tool of ["ffind", "fffind"])
    assert.equal((await ask({ tool, query: "alpha" })).text, "alpha.txt");
  assert.equal((await ask(grep)).text, "alpha.txt:2: hello 😀");
  assert.match((await ask({ ...grep, mode: "regex", query: "^hel.o" })).text, /alpha.txt:2:/);
  assert.equal((await ask({ ...grep, query: "external_unique" })).text, "No matches.");
  assert.match((await ask({ ...grep, query: "wide", limit: 100 })).text, /\[truncated\]/);
  for (const input of ["{", { ...grep, root: "/" }, { ...grep, limit: 101 }, { ...grep, mode: "shell" }])
    assert.ok((await ask(input)).error);
  writeFileSync(join(cwd, "fresh.txt"), "watched_marker\n");
  let found;
  for (let i = 0; i < 50; i++) {
    await pause(100);
    found = (await ask({ ...grep, query: "watched_marker" })).text;
    if (found.includes("fresh.txt")) break;
  }
  assert.equal(found, "fresh.txt:1: watched_marker");
  assert.match((await ask({ ...grep, rescan: true })).text, /alpha.txt/);
  const exit = once(child, "exit");
  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
  clearTimeout(timer);
  console.log(
    "PASS: root guards, NDJSON, both aliases, literal and regex grep, symlink exclusion, UTF-8 limit, watch, rescan, EOF",
  );
} finally {
  child?.kill();
  rmSync(home, { recursive: true, force: true });
}
