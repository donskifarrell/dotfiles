# Task: fix concurrency and retry bugs in the cached loader

Repo: Node 24, ES modules, no dependencies. Run tests with `npm test`.
`src/loader.js` exports `createLoader(fetchFn, { retries, backoffMs, sleep })` returning `{ load(key), clear(key?) }`. Keep this public API exactly (same export, same option names, `load` returns a promise, the returned object has exactly `load` and `clear`).

Bug reports from production:
1. Ten simultaneous `load('same-key')` calls trigger ten fetches. Concurrent loads of one key must share a single in-flight fetch and all get the same value (or the same rejection).
2. Two different keys failing at the same time use up each other's retry budget, so loads fail although each key only failed `retries` times. Retry counting must be per load, independent of other keys and calls.
3. After `clear(key)` (or `clear()`) while a fetch for that key is in flight, the late result still gets written into the cache. A cleared in-flight result must not be cached; the next `load` must fetch again. Callers already waiting on that fetch still receive its result.

Also: a failed load (after all retries) must not be cached; the next `load` starts a fresh fetch with a fresh retry budget. The error thrown is the last error from `fetchFn`. A successful value is cached and returned by later `load` calls without fetching. `fetchFn` is called at most `1 + retries` times per load.

Reproduce each bug with a regression test under `test/` first (tests must fail on the current code), then fix. Existing tests must keep passing. Do not delete or weaken tests.
