// deterministic filler ADR generator (lab-only, not shown to worker)
import fs from "node:fs";
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const topics = [
  "structured logging",
  "database naming",
  "CI caching",
  "feature flags",
  "error envelopes",
  "pagination",
  "retry budgets",
  "observability labels",
  "secrets rotation",
  "API versioning",
  "queue naming",
  "timezone handling in jobs",
  "audit trail retention",
  "code owners",
  "dependency pinning",
  "release trains",
  "blue/green cutover",
  "cache invalidation",
  "idempotency keys",
  "locale formats",
  "file upload limits",
  "session expiry",
  "webhook signing",
  "search indexing",
  "metrics cardinality",
  "backup cadence",
  "incident severity",
  "service ownership",
  "schema migrations",
  "rate limit headers",
];
const verbs = ["must", "should", "will", "may", "is expected to"];
const subj = [
  "The platform team",
  "Each service",
  "The gateway",
  "Every worker",
  "The shared library",
  "A deployment",
  "The on-call engineer",
  "The data team",
  "Any client SDK",
  "The scheduler",
];
const acts = [
  "record a correlation id on every request",
  "prefer additive changes over breaking ones",
  "keep names lower_snake_case",
  "document defaults next to the config key",
  "emit one log line per state change",
  "avoid global mutable state",
  "review exceptions in the weekly sync",
  "fail closed when a dependency is unavailable",
  "expose a health endpoint with a version field",
  "cap retries at three with jitter",
  "store timestamps in UTC",
  "log the decision, not the payload",
  "size queues for twice the observed peak",
  "rotate credentials every ninety days",
  "tag every metric with service and environment",
];
const para = (n) =>
  Array.from(
    { length: n },
    () =>
      `${pick(subj)} ${pick(verbs)} ${pick(acts)}. ${pick(subj)} ${pick(verbs)} ${pick(acts)}, which keeps ${pick(topics)} predictable across teams.`,
  ).join(" ");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const ids = [
  3, 4, 5, 6, 8, 9, 10, 11, 13, 14, 16, 17, 18, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37,
];
const index = [
  "# Architecture decision records",
  "",
  'Authoritative list. A record marked "superseded" must not be followed.',
  "",
];
for (const id of ids) {
  const t = topics[(id * 7) % topics.length];
  const name = `adr-${String(id).padStart(4, "0")}-${t.replace(/[^a-z]+/g, "-")}.md`;
  let body = `# ADR-${String(id).padStart(4, "0")}: ${t}\n\nStatus: accepted\n\n## Context\n\n${para(14)}\n\n## Decision\n\n${para(12)}\n\n## Consequences\n\n${para(14)}\n\n## Notes\n\n${para(10)}\n`;
  fs.writeFileSync(`${out}/${name}`, body);
  index.push(`- ADR-${String(id).padStart(4, "0")} ${t} (${name})`);
}
fs.writeFileSync(`${out}/_filler-index.txt`, index.join("\n"));
