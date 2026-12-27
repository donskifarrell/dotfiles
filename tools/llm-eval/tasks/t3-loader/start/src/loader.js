// createLoader(fetchFn, { retries, backoffMs, sleep }) -> { load(key), clear(key?) }
// load() resolves with fetchFn(key), cached after success. Failed fetches are retried
// `retries` times with exponential backoff (backoffMs, 2x, 4x, ...) via sleep(ms).
export function createLoader(
  fetchFn,
  { retries = 2, backoffMs = 50, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  const cache = new Map();
  let attempts = 0;

  async function run(key) {
    for (;;) {
      try {
        const v = await fetchFn(key);
        attempts = 0;
        return v;
      } catch (e) {
        if (++attempts > retries) {
          attempts = 0;
          throw e;
        }
        await sleep(backoffMs * 2 ** (attempts - 1));
      }
    }
  }

  return {
    async load(key) {
      if (cache.has(key)) return cache.get(key);
      const v = await run(key);
      cache.set(key, v);
      return v;
    },
    clear(key) {
      if (key === undefined) cache.clear();
      else cache.delete(key);
    },
  };
}
