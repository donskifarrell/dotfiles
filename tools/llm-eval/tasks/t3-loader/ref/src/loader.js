export function createLoader(
  fetchFn,
  { retries = 2, backoffMs = 50, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  const cache = new Map();
  const inflight = new Map();

  async function run(key) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchFn(key);
      } catch (e) {
        if (attempt >= retries) throw e;
        await sleep(backoffMs * 2 ** attempt);
      }
    }
  }

  return {
    load(key) {
      if (cache.has(key)) return Promise.resolve(cache.get(key));
      const existing = inflight.get(key);
      if (existing) return existing.promise;
      const entry = {};
      entry.promise = run(key).then(
        (v) => {
          if (inflight.get(key) === entry) {
            inflight.delete(key);
            cache.set(key, v);
          }
          return v;
        },
        (e) => {
          if (inflight.get(key) === entry) inflight.delete(key);
          throw e;
        },
      );
      inflight.set(key, entry);
      return entry.promise;
    },
    clear(key) {
      if (key === undefined) {
        cache.clear();
        inflight.clear();
      } else {
        cache.delete(key);
        inflight.delete(key);
      }
    },
  };
}
