/**
 * Thin same-origin HTTP transport for GoMate clients (Phase 0 slice).
 *
 * Requests target `origin` + `/v1/...`; on the Web entry that origin is the
 * page's own origin, so the browser sends the host-only session cookie.
 * Native hosts pass the public API domain and a bearer token instead.
 *
 * The OpenAPI snapshot and generated types (task #6) replace the small
 * hand-written DTOs below; the transport keeps the Problem Details
 * handling defined in docs/api-contract-phase1.md §0.3.
 */

import { isTRPCClientError } from "@trpc/client";

export type * from "./types";
export type { ActivitiesListInput, LocationsListInput } from "@gomate/api-contract";
export { createTrpcClient, type GoMateTrpcClient, type TrpcClientOptions } from "./trpc";

export interface ProblemIssue {
  path: string;
  code: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  request_id?: string;
  detail?: string;
  errors?: ProblemIssue[];
  [key: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: ProblemDetails | null;
  /** `Retry-After` in seconds when the response carried one (429 throttles). */
  readonly retryAfter: number | null;

  constructor(
    status: number,
    code: string,
    problem: ProblemDetails | null,
    retryAfter: number | null = null,
  ) {
    super(problem?.title ?? `HTTP ${status} (${code})`);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.problem = problem;
    this.retryAfter = retryAfter;
  }
}

export function trpcErrorToApiError(error: unknown): ApiError | null {
  if (!isTRPCClientError(error)) return null;
  const responseJSON = error.meta?.["responseJSON"];
  const responseError = Array.isArray(responseJSON)
    ? (responseJSON[0] as { error?: { json?: { data?: unknown } } } | undefined)?.error?.json
    : undefined;
  const data = (error.data ?? responseError?.data) as
    | { code?: unknown; httpStatus?: unknown; requestId?: unknown; errors?: unknown }
    | null
    | undefined;
  const response = error.meta?.["response"];
  const responseStatus = response instanceof Response ? response.status : undefined;
  const status = typeof data?.httpStatus === "number" ? data.httpStatus : (responseStatus ?? 500);
  const code = typeof data?.code === "string" ? data.code : `http_${status}`;
  const requestId = typeof data?.requestId === "string" ? data.requestId : undefined;
  const errors = Array.isArray(data?.errors) ? (data.errors as ProblemIssue[]) : undefined;
  const problem: ProblemDetails = {
    type: `urn:gomate:problem:${code}`,
    title: error.message,
    status,
    code,
    ...(requestId ? { request_id: requestId } : {}),
    ...(errors ? { errors } : {}),
  };
  const retryAfter =
    response instanceof Response ? parseRetryAfter(response.headers.get("retry-after")) : null;
  return new ApiError(status, code, problem, retryAfter);
}

/** Seconds from a `Retry-After` header (delta-seconds or HTTP date), or null. */
function parseRetryAfter(value: string | null): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

export interface ApiRequestOptions {
  /** Origin the API lives on (`https://app.example` on the Web entry). */
  origin: string;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Adds an opaque bearer token (native hosts; contract §8). */
  accessToken?: string | null;
}

export interface ApiResponse<T> {
  status: number;
  data: T;
}

function isProblem(value: unknown): value is ProblemDetails {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === "string" && typeof candidate.status === "number";
}

function isOAuthError(value: unknown): value is { error: string; error_description?: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.error === "string";
}

/**
 * Sends one request to the same-origin Web entry and returns the parsed JSON
 * body. Non-2xx responses throw `ApiError` carrying the stable `code`.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions,
): Promise<ApiResponse<T>> {
  const url = new URL(path, options.origin).toString();
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: string | undefined;

  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(options.body);
  }

  const init: RequestInit = {
    method,
    headers,
    credentials: "same-origin",
  };
  if (payload !== undefined) init.body = payload;
  if (options.signal !== undefined) init.signal = options.signal;

  const response = await fetch(url, init);
  return parseResponse<T>(response);
}

export interface ApiFormRequestOptions {
  /** Origin the API lives on (`https://app.example` on the Web entry). */
  origin: string;
  method?: "POST" | "PUT";
  /** Multipart payload; the transport leaves `Content-Type` to the runtime for the boundary. */
  form: FormData;
  signal?: AbortSignal;
  /** Adds an opaque bearer token (native hosts; contract §8). */
  accessToken?: string | null;
}

/**
 * Sends one multipart `FormData` request (no caller-supplied `Content-Type`,
 * so the runtime writes the boundary) and parses the JSON response the same
 * way as `apiRequest`.
 */
export async function apiFormRequest<T>(
  path: string,
  options: ApiFormRequestOptions,
): Promise<ApiResponse<T>> {
  const url = new URL(path, options.origin).toString();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;
  const init: RequestInit = {
    method: options.method ?? "POST",
    headers,
    body: options.form,
    credentials: "same-origin",
  };
  if (options.signal !== undefined) init.signal = options.signal;
  const response = await fetch(url, init);
  return parseResponse<T>(response);
}

async function parseResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const problem = isProblem(parsed) ? parsed : null;
    const oauthError = isOAuthError(parsed) ? parsed.error : null;
    const code = problem?.code ?? oauthError ?? `http_${response.status}`;
    throw new ApiError(
      response.status,
      code,
      problem,
      parseRetryAfter(response.headers.get("retry-after")),
    );
  }

  return { status: response.status, data: parsed as T };
}
