import fs from "node:fs";
import os from "node:os";
import path from "node:path";
export const R = process.env.REPO;
export const cli = await import(R + "/src/cli.js");
export const svc = await import(R + "/src/service.js");
export const led = await import(R + "/src/ledger.js");
export function fixture(name = "v1-ledger.json") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hid-"));
  const file = path.join(dir, "l.json");
  fs.copyFileSync(new URL("./fixtures/" + name, import.meta.url), file);
  const lines = [];
  const call = (...argv) => {
    lines.length = 0;
    const code = cli.run(argv, { ledgerPath: file, out: (l) => lines.push(l) });
    return { code, lines: [...lines] };
  };
  return { file, call, read: () => JSON.parse(fs.readFileSync(file, "utf8")) };
}
