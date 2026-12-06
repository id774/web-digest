// Provides a shared HTTP request function with a timeout for all adapters.
//
// This is what makes the 120-second timeout and the no-automatic-retry rule
// identical across every adapter without each of them reimplementing an
// AbortController and a race against a timer. It knows nothing about any
// provider's protocol: it returns a raw outcome, and each adapter maps that
// outcome to its own error kinds and parses its own response format.

// Two minutes. A whole page summarized in one non-streaming request is a slow
// request by nature, and a limit short enough to cut a working run would turn
// a succeeding summary into an error the reader cannot act on.
export const REQUEST_TIMEOUT_MS = 120000;

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// Applies one timeout to the entire request, including reading the body.
// A failed run is never retried automatically. An ordinary page uses one
// request. A staged long-page run uses one request per chunk and integration
// step. All of these requests are parts of the same run, not retries, and
// use the provider selected at the start.
//
// Resolves to one of:
//   { cancelled: true }
//   { timedOut: true }
//   { timedOut: false, unreachable: true }
//   { timedOut: false, unreachable: false, ok, status, data }
export async function sendRequest(
  request,
  { fetchImpl, timeoutMs = REQUEST_TIMEOUT_MS, signal } = {},
) {
  if (signal?.aborted) return { cancelled: true };

  const send = fetchImpl || globalThis.fetch;
  const controller = new AbortController();
  let timer;
  let detachCancellation = () => {};
  const cancellation = new Promise((resolve) => {
    if (!signal) return;
    const onAbort = () => {
      controller.abort();
      resolve({ cancelled: true });
    };
    signal.addEventListener("abort", onAbort, { once: true });
    detachCancellation = () => signal.removeEventListener("abort", onAbort);
    if (signal.aborted) onAbort();
  });

  const operation = (async () => {
    if (signal?.aborted) return { cancelled: true };
    try {
      const response = await send(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        signal: controller.signal,
        redirect: "error",
      });
      const data = await readJson(response);
      if (signal?.aborted) return { cancelled: true };
      if (controller.signal.aborted) return { timedOut: true };
      return {
        timedOut: false,
        unreachable: false,
        ok: response.ok,
        status: response.status,
        data,
      };
    } catch {
      if (signal?.aborted) return { cancelled: true };
      if (controller.signal.aborted) return { timedOut: true };
      return { timedOut: false, unreachable: true };
    }
  })();

  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ timedOut: true });
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation, timeout, cancellation]);
  } finally {
    clearTimeout(timer);
    detachCancellation();
  }
}
