import { FileFinder } from "@ff-labs/fff-node";
import { once } from "node:events";
import { realpathSync } from "node:fs";
import { userInfo } from "node:os";
import { resolve, sep } from "node:path";
import { createInterface } from "node:readline";

// One process per machine/folder. Never accept a path or database from a request.
const root = realpathSync(process.cwd());
const homes = [process.env.HOME];
try {
  homes.push(userInfo().homedir);
} catch {
  // Minimal jails have no passwd database.
}
const protectedRoot =
  root === sep ||
  root === "/home" ||
  homes.some((home) => {
    if (!home) return false;
    try {
      return root === realpathSync(home);
    } catch {
      return root === resolve(home);
    }
  });
let finder;
function destroy() {
  finder?.destroy();
  finder = undefined;
}
process.once("exit", destroy);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => process.exit());

function value(result) {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
function bounded(input) {
  const max = 32 * 1024;
  const bytes = Buffer.from(input);
  if (bytes.length <= max) return input;
  const suffix = "\n[truncated]";
  let end = max - Buffer.byteLength(suffix);
  while ((bytes[end] & 0xc0) === 0x80) end--;
  return bytes.toString("utf8", 0, end) + suffix;
}
function visible(path) {
  // Ignore vanished results, stale watcher entries and symlinks out of the scan.
  const file = resolve(root, path);
  if (!file.startsWith(root + sep)) return false;
  try {
    return realpathSync(file) === file;
  } catch {
    return false;
  }
}
async function search(request) {
  if (
    !request ||
    typeof request !== "object" ||
    Object.keys(request).some((k) => !["tool", "query", "mode", "limit", "rescan"].includes(k))
  )
    throw new Error("Invalid request");
  const { tool, query, mode = "plain", limit = 30, rescan = false } = request;
  const grep = tool === "ffgrep";
  if (!grep && !["fffind", "ffind"].includes(tool)) throw new Error("Unknown search tool");
  if (
    typeof query !== "string" ||
    (grep && !query) ||
    query.includes("\0") ||
    Buffer.byteLength(query) > 8192
  )
    throw new Error("Invalid query");
  if (
    !["plain", "regex", "fuzzy"].includes(mode) ||
    typeof rescan !== "boolean" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error("Invalid search options");
  if (protectedRoot) throw new Error("Choose a project folder, not root or home");
  if (!finder) finder = value(FileFinder.create({ basePath: root, aiMode: true, disableWatch: false }));
  else if (rescan) value(finder.scanFiles());
  if (!value(await finder.waitForScan(30000))) throw new Error("Index not ready; retry");
  const result = value(
    grep ? finder.grep(query, { mode, pageSize: limit }) : finder.fileSearch(query, { pageSize: limit }),
  );
  if (result.regexFallbackError) throw new Error(result.regexFallbackError);
  const lines = [];
  for (const item of result.items.slice(0, limit)) {
    if (!visible(item.relativePath)) continue;
    const line = grep ? `${item.relativePath}:${item.lineNumber}: ${item.lineContent}` : item.relativePath;
    lines.push(line.replace(/[\x00-\x08\x0a-\x1f\x7f]/g, " "));
  }
  if (grep ? result.nextCursor : result.totalMatched > limit) lines.push("[more results available]");
  return bounded(lines.join("\n") || "No matches.");
}

// Serial processing preserves request order and native handle ownership.
const input = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
try {
  for await (const line of input) {
    let reply;
    try {
      reply = { text: await search(JSON.parse(line)) };
    } catch (e) {
      reply = { error: bounded(String(e.message ?? e)) };
    }
    if (!process.stdout.write(JSON.stringify(reply) + "\n")) await once(process.stdout, "drain");
  }
} finally {
  destroy();
}
