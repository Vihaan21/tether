export class ProviderHttpError extends Error {
  constructor(readonly status: number) {
    super(`Provider HTTP error: ${status}`);
  }
}

// Includes response decoding in the deadline; never include a URL or body in errors.
export async function fetchJson<T>(url: string, init: RequestInit = {}, options: { timeoutMs?: number; backoffMs?: number } = {}): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Provider request timed out"));
        }, options.timeoutMs ?? 8000);
      });
      const request = (async () => {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (!response.ok) {
          await response.body?.cancel();
          throw new ProviderHttpError(response.status);
        }
        return await response.json() as T;
      })();
      return await Promise.race([request, timeout]);
    } catch (error) {
      const retryable = error instanceof ProviderHttpError
        ? error.status === 429 || error.status >= 500
        : !(error instanceof SyntaxError);
      if (attempt === 1 || !retryable) {
        if (error instanceof ProviderHttpError) throw error;
        throw new Error(error instanceof SyntaxError ? "Provider returned invalid JSON" : "Provider request failed");
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, options.backoffMs ?? 200));
  }
  throw new Error("Provider request failed");
}
