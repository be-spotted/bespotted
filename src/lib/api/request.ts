import { ApiRequestError } from "./ApiRequestError";
import { CLIENT_ERROR_COPY } from "./apiErrorCopy";
import { fetchWithUploadProgress, type UploadProgress } from "./uploadProgress";

export type ApiTokenGetter = (
  skipCache?: boolean,
) => Promise<string | null | undefined>;

export type ApiRequestOptions = { timeoutMs?: number; onUploadProgress?: UploadProgress };

export type ApiRequest = (
  path: string,
  init?: RequestInit,
  options?: ApiRequestOptions,
) => Promise<Response>;

export type ApiRequestConfig = {
  baseUrl: string;
  getToken: ApiTokenGetter;
  refreshOnUnauthorized: boolean;
  fetchImpl?: typeof fetch;
  onAccountRestricted?: () => void;
};

export const READ_TIMEOUT_MS = 15_000;
// Writes can wait on server moderation, which has its own queue and timeouts.
export const WRITE_TIMEOUT_MS = 60_000;
export const LONG_REQUEST_TIMEOUT_MS = 10 * 60_000;

const defaultTimeout = (init?: RequestInit) =>
  !init?.method || init.method.toUpperCase() === "GET"
    ? READ_TIMEOUT_MS
    : WRITE_TIMEOUT_MS;

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
) {
  const callerSignal = init.signal ?? null;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (callerSignal?.aborted) controller.abort();
  else callerSignal?.addEventListener("abort", forwardAbort);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (callerSignal?.aborted) throw error;
    throw new ApiRequestError(
      timedOut
        ? {
            message: CLIENT_ERROR_COPY.pl.timeout,
            status: 0,
            code: "timeout",
            retryable: true,
          }
        : {
            message: CLIENT_ERROR_COPY.pl.networkError,
            status: 0,
            code: "network_error",
            retryable: true,
          },
    );
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }
}

export function createApiRequest({
  baseUrl,
  getToken,
  refreshOnUnauthorized,
  fetchImpl = (input, init) => fetch(input, init),
  onAccountRestricted,
}: ApiRequestConfig): ApiRequest {
  return async (path, init, options) => {
    const timeoutMs = options?.timeoutMs ?? defaultTimeout(init);
    const progress = options?.onUploadProgress;
    const transport =
      progress && typeof XMLHttpRequest !== "undefined"
        ? fetchWithUploadProgress(progress)
        : fetchImpl;
    let jwt: string | null | undefined;
    try {
      jwt = await getToken();
    } catch {
      try {
        jwt = await getToken(true);
      } catch {
        throw new ApiRequestError({
          message: CLIENT_ERROR_COPY.pl.unauthorized,
          status: 401,
          code: "unauthorized",
        });
      }
    }
    const send = (requestToken: string | null | undefined) =>
      fetchWithTimeout(
        transport,
        `${baseUrl}${path}`,
        {
          ...init,
          headers: {
            ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}),
            ...(init?.headers as Record<string, string> | undefined),
          },
        },
        timeoutMs,
      );
    let response = await send(jwt);
    if (response.status === 401 && refreshOnUnauthorized) {
      jwt = await getToken(true);
      if (jwt) response = await send(jwt);
    }
    if (!response.ok) {
      const error = await ApiRequestError.fromResponse(response);
      if (error.accountRestricted) onAccountRestricted?.();
      throw error;
    }
    return response;
  };
}

export async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export const jsonBody = (
  method: "POST" | "PUT" | "PATCH",
  body: unknown,
): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export type QueryValue = string | number | boolean | null | undefined;

export function queryString(params: Record<string, QueryValue>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

export const audiencePath = (guest: boolean | undefined, path: string) =>
  guest ? `/api/public${path}` : `/api${path}`;

export const segment = encodeURIComponent;
