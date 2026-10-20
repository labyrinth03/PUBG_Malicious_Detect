// The slot covers downloading and parsing the body, not just response headers.
export function createJsonRequester(fetchImpl, { limit = 6, maxQueue = 100, timeoutMs = 15000 } = {}) {
  let active = 0;
  const queue = [];
  return function requestJson(url, options = {}) {
    if (active >= limit && queue.length >= maxQueue) {
      return Promise.reject(new Error("요청이 많습니다. 잠시 후 다시 시도해주세요."));
    }
    return new Promise((resolve, reject) => {
      async function run() {
        active += 1;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetchImpl(url, { ...options, signal: controller.signal });
          if (!response.ok) {
            const error = new Error(`Upstream error ${response.status}: ${response.statusText}`);
            error.status = response.status;
            throw error;
          }
          resolve(await response.json());
        } catch (error) {
          reject(error);
        } finally {
          clearTimeout(timer);
          active -= 1;
          queue.shift()?.();
        }
      }
      if (active < limit) void run();
      else queue.push(run);
    });
  };
}
