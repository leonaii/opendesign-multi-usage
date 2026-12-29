import { timeoutSignal } from "./timeout.js";

/** Upper bound for one upstream JSON response body. */
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export type JsonCall =
  | { response: Response; body: unknown }
  | { failure: "network" };

/**
 * Fetch a JSON API endpoint without following redirects, cap the time spent including reading
 * the body, and cap the response size before parsing.
 */
export async function getJson(
  fetchApi: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<JsonCall> {
  const timeout = timeoutSignal(timeoutMs);
  try {
    const response = await fetchApi(url, {
      headers,
      redirect: "error",
      signal: timeout.signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { response, body: null };
    }
    return { response, body: await readJson(response) };
  } catch {
    return { failure: "network" };
  } finally {
    timeout.dispose();
  }
}

async function readJson(response: Response): Promise<unknown> {
  const declared = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  try {
    const stream = response.body;
    if (!stream) {
      const text = await response.text();
      if (text.length > MAX_RESPONSE_BYTES) return null;
      return JSON.parse(text);
    }
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      received += value.byteLength;
      if (received > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(merged));
  } catch {
    return null;
  }
}
