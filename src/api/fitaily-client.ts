import { fitailyApiUrl } from "../config.js";

export class FitailyApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Params = Record<string, string | number | boolean | undefined>;

async function requestJson<T>(
  accessToken: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opts: { params?: Params; body?: unknown; timeoutMs: number; unwrap: boolean; tolerantJson?: boolean },
): Promise<T> {
  const url = new URL(fitailyApiUrl() + path);
  for (const [k, v] of Object.entries(opts.params || {})) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(method === "GET" ? {} : { "Content-Type": "application/json" }),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      // Fail fast instead of hanging a model turn on a stalled backend.
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch {
    throw new FitailyApiError(502, "Fitaily API is unreachable");
  }
  if (res.status === 401) {
    throw new FitailyApiError(401, "Fitaily authorization failed");
  }
  if (res.status === 403) {
    // Usually a rule (private recipe, someone else's item), not a broken login.
    throw new FitailyApiError(403, "Fitaily does not allow this action (403)");
  }
  if (!res.ok) {
    // Never leak backend bodies to the model; status is enough to branch on.
    throw new FitailyApiError(res.status, `Fitaily API error (${res.status})`);
  }
  if (res.status === 204) return {} as T;
  const json = (opts.tolerantJson ? await res.json().catch(() => ({})) : await res.json()) as Record<string, unknown>;
  return (opts.unwrap ? (json?.data ?? json) : json) as T;
}

/** Authenticated JSON write (POST/PUT/PATCH/DELETE). Returns unwrapped data. */
export async function fitailySend<T>(
  accessToken: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  return requestJson<T>(accessToken, method, path, { body, timeoutMs: 15000, unwrap: true, tolerantJson: true });
}

/** Thin authenticated fetch to the existing backend. No caching, no DB. */
export async function fitailyGet<T>(accessToken: string, path: string, params?: Params): Promise<T> {
  return requestJson<T>(accessToken, "GET", path, { params, timeoutMs: 10000, unwrap: true });
}

/**
 * Same as {@link fitailyGet} but keeps the whole envelope (e.g. `pagination`).
 * Use it when the caller needs metadata that lives outside `data`.
 */
export async function fitailyGetRaw<T>(accessToken: string, path: string, params?: Params): Promise<T> {
  return requestJson<T>(accessToken, "GET", path, { params, timeoutMs: 10000, unwrap: false });
}
