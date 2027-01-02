import { open, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type { Report } from "./contract.js";

const hosts = ["abhaile", "eachtrach"];
function findings(rows: unknown): Report["findings"] {
  if (!Array.isArray(rows)) throw Error();
  const result = new Map<string, Report["findings"][number]>();
  for (const row of rows) {
    const { pname, version, affected_by, cvssv3_basescore: scores } = row;
    if (
      scores !== undefined &&
      (!scores || typeof scores !== "object" || Array.isArray(scores))
    )
      throw Error();
    if (
      ![pname, version].every(
        (v) => typeof v === "string" && /^[a-zA-Z0-9+._?=-]{1,256}$/.test(v),
      ) ||
      !Array.isArray(affected_by)
    )
      throw Error();
    for (const cve of affected_by) {
      if (typeof cve !== "string" || !/^CVE-\d{4}-\d{4,20}$/.test(cve))
        throw Error();
      const score = scores?.[cve] ?? null;
      if (
        score !== null &&
        (!Number.isFinite(score) || score < 0 || score > 10)
      )
        throw Error();
      result.set(JSON.stringify([pname, version, cve]), {
        pname,
        version,
        cve,
        score,
      });
    }
  }
  return [...result.values()].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
async function report(dir: string, host: string): Promise<Report> {
  const warnings: string[] = [];
  try {
    await stat(join(dir, host + ".error.json"));
    warnings.push("Latest scan failed.");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT")
      warnings.push("Cannot check scan status.");
  }
  try {
    const file = await open(
      join(dir, host + ".json"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const meta = await file.stat();
      if (!meta.isFile() || meta.size > 32 * 1024 * 1024) throw Error();
      const { scanned_at, skipped_paths, packages } = JSON.parse(
        await file.readFile("utf8"),
      );
      if (
        typeof scanned_at !== "string" ||
        !Number.isFinite(Date.parse(scanned_at)) ||
        !Number.isSafeInteger(skipped_paths) ||
        skipped_paths < 0
      )
        throw Error();
      const time = Date.parse(scanned_at);
      if (Date.now() - time > 36 * 3600000)
        warnings.push("Report is over 36 hours old.");
      if (time > Date.now()) warnings.push("Scan time is in the future.");
      if (skipped_paths)
        warnings.push(`Incomplete coverage: ${skipped_paths} skipped paths.`);
      return { host, time, findings: findings(packages), warnings };
    } finally {
      await file.close();
    }
  } catch {
    return {
      host,
      time: null,
      warnings: [...warnings, "Report missing, unreadable or invalid."],
      findings: [],
    };
  }
}
export function reports(
  dir = join(
    process.env.XDG_STATE_HOME || join(homedir(), ".local/state"),
    "vulnix-scan",
  ),
) {
  return Promise.all(hosts.map((host) => report(dir, host)));
}
