/// <reference types="@cloudflare/vitest-plugin/types" />
import { env, SELF } from "cloudflare:test";
import { exports as workerExports } from "cloudflare:workers";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { base64Url } from "../src/auth";
import type { Env } from "../src/env";

export const APP_ORIGIN = "https://app.gomate.test";
export const API_ORIGIN = "https://api.gomate.test";

export const testEnv = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[] };

type Entrypoint = { fetch(request: Request): Promise<Response> };

/** Calls the public API entry (default export), as the API domain would. */
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const pseudo = isPseudoTrpcPath(path) ? trpcInput(path, init) : null;
  const method = (init.method ?? "GET").toUpperCase();
  const actualPath = pseudo
    ? method === "GET"
      ? `/v1/trpc/${pseudo.procedure}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: pseudo.input }))}`
      : `/v1/trpc/${pseudo.procedure}?batch=1`
    : path;
  const request = new Request(
    `${API_ORIGIN}${actualPath}`,
    pseudo && method !== "GET"
      ? {
          ...init,
          method: "POST",
          body: JSON.stringify({ 0: pseudo.input }),
          headers: { "content-type": "application/json", ...(init.headers ?? {}) },
        }
      : init,
  );
  const response = await SELF.fetch(request);
  return pseudo ? unwrapTrpcResponse(response) : response;
}

/** Calls the Web service-binding entrypoint (WebEntry), as gomate-web would. */
export async function web(path: string, init: RequestInit = {}): Promise<Response> {
  const entry = (workerExports as unknown as Record<string, Entrypoint>).WebEntry;
  if (!entry) throw new Error("WebEntry service entrypoint is not exported");
  // The Web Worker forwards requests with redirect: "manual" (contract §8);
  // service-binding calls otherwise follow 302s into paths the API does not serve.
  const pseudo = isPseudoTrpcPath(path) ? trpcInput(path, init) : null;
  const method = (init.method ?? "GET").toUpperCase();
  const actualPath = pseudo
    ? method === "GET"
      ? `/v1/trpc/${pseudo.procedure}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: pseudo.input }))}`
      : `/v1/trpc/${pseudo.procedure}?batch=1`
    : path;
  const request = new Request(
    `${APP_ORIGIN}${actualPath}`,
    pseudo && method !== "GET"
      ? {
          redirect: "manual",
          ...init,
          method: "POST",
          body: JSON.stringify({ 0: pseudo.input }),
          headers: { "content-type": "application/json", ...(init.headers ?? {}) },
        }
      : { redirect: "manual", ...init },
  );
  const response = await entry.fetch(request);
  return pseudo ? unwrapTrpcResponse(response) : response;
}

function isPseudoTrpcPath(path: string): boolean {
  return path.startsWith("/v1/trpc/") && !path.includes("batch=1");
}

function trpcInput(
  path: string,
  init: RequestInit,
): { procedure: string; input: Record<string, unknown> } | null {
  const parsed = new URL(path, API_ORIGIN);
  const suffix = parsed.pathname.slice("/v1/trpc/".length);
  const parts = suffix.split("/").filter(Boolean);
  if (parts.length === 0) return null;
  const [root, id, action, target, tail] = parts;
  const query = parsed.searchParams;
  const body =
    typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
  const snake = (name: string): unknown => body[name];
  const listInput = (prefix: string): Record<string, unknown> => ({
    ...(query.get("city_id") ? { cityId: query.get("city_id") } : {}),
    ...(query.get("location_id") ? { locationId: query.get("location_id") } : {}),
    ...(query.get("type") ? { type: query.get("type") } : {}),
    ...(query.has("tag_ids") ? { tagIds: query.get("tag_ids")!.split(",").filter(Boolean) } : {}),
    ...(query.get("q") ? { q: query.get("q") } : {}),
    ...(query.has("has_open")
      ? { hasOpen: query.get("has_open") === "1" ? true : query.get("has_open") }
      : {}),
    ...(query.get("role") ? { role: query.get("role") } : {}),
    ...(query.get("when") ? { when: query.get("when") } : {}),
    ...(query.get("cursor") ? { cursor: query.get("cursor") } : { cursor: null }),
    limit: Number(query.get("limit") ?? 20),
    ...(prefix === "locations.list" ? {} : {}),
  });
  if (root === "catalog.cities" || root === "catalog.tags") return { procedure: root, input: {} };
  if (root === "locations.list")
    return { procedure: id ? "locations.get" : root, input: id ? { id } : listInput(root) };
  if (root === "locations.get") return { procedure: root, input: { id } };
  if (root === "activities.list") {
    if (!id && (init.method ?? "GET").toUpperCase() !== "GET") {
      return {
        procedure: "activities.publish",
        input: {
          requestKey: snake("request_key"),
          title: snake("title"),
          description: snake("description") ?? "",
          primaryLocationId: snake("primary_location_id"),
          type: snake("type"),
          tagIds: snake("tag_ids") ?? [],
          startsAt: snake("starts_at"),
          endsAt: snake("ends_at"),
          capacity: snake("capacity"),
          isMultiStop: snake("is_multi_stop") ?? false,
        },
      };
    }
    if (!id) return { procedure: root, input: listInput(root) };
    if ((init.method ?? "GET").toUpperCase() === "PATCH")
      return {
        procedure: "activities.patch",
        input: {
          id,
          planRevision: snake("plan_revision"),
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.type !== undefined ? { type: body.type } : {}),
          ...(body.tag_ids !== undefined ? { tagIds: body.tag_ids } : {}),
          ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
          ...(body.is_multi_stop !== undefined ? { isMultiStop: body.is_multi_stop } : {}),
          ...(body.starts_at !== undefined ? { startsAt: body.starts_at } : {}),
          ...(body.ends_at !== undefined ? { endsAt: body.ends_at } : {}),
          ...(body.primary_location_id !== undefined
            ? { primaryLocationId: body.primary_location_id }
            : {}),
        },
      };
    if (action === "members" && tail === "remove")
      return { procedure: "activities.removeMember", input: { id, userId: target } };
    if (action === "members") return { procedure: "activities.members", input: { id } };
    if (["join", "leave", "confirm", "cancel"].includes(action ?? "")) {
      return {
        procedure: `activities.${action}`,
        input: {
          id,
          ...(body.plan_revision !== undefined ? { planRevision: body.plan_revision } : {}),
        },
      };
    }
    if (action === "remove")
      return { procedure: "activities.removeMember", input: { id, userId: body.user_id } };
    return { procedure: "activities.get", input: { id } };
  }
  if (root === "activities.myList") return { procedure: root, input: listInput(root) };
  if (root === "activities.publish") {
    return {
      procedure: root,
      input: {
        requestKey: snake("request_key"),
        title: snake("title"),
        description: snake("description") ?? "",
        primaryLocationId: snake("primary_location_id"),
        type: snake("type"),
        tagIds: snake("tag_ids") ?? [],
        startsAt: snake("starts_at"),
        endsAt: snake("ends_at"),
        capacity: snake("capacity"),
        isMultiStop: snake("is_multi_stop") ?? false,
      },
    };
  }
  if (root === "activities.patch")
    return {
      procedure: root,
      input: {
        id,
        planRevision: snake("plan_revision"),
        ...(body.title !== undefined ? { title: body.title } : {}),
      },
    };
  if (root === "me.get")
    return {
      procedure: (init.method ?? "GET").toUpperCase() === "PATCH" ? "me.patch" : root,
      input: (init.method ?? "GET").toUpperCase() === "PATCH" ? body : {},
    };
  if (root === "me.patch") return { procedure: root, input: body };
  return null;
}

async function unwrapTrpcResponse(response: Response): Promise<Response> {
  const parsed = (await response.json()) as unknown;
  if (!Array.isArray(parsed))
    return new Response(JSON.stringify(parsed), {
      status: response.status,
      headers: response.headers,
    });
  const body = parsed as Array<{
    result?: { data?: unknown };
    error?: { data?: Record<string, unknown> };
  }>;
  const item = body[0] ?? {};
  if (item.error) {
    const data = item.error.data ?? {};
    const status = typeof data.httpStatus === "number" ? data.httpStatus : 500;
    return new Response(JSON.stringify({ ...data, status, request_id: data.requestId }), {
      status,
      headers: response.headers,
    });
  }
  return new Response(JSON.stringify(item.result?.data ?? null), {
    status: 200,
    headers: response.headers,
  });
}

export function trpcGet(
  procedure: string,
  input: unknown,
  init: RequestInit = {},
  transport = api,
): Promise<Response> {
  const encoded = encodeURIComponent(JSON.stringify({ 0: input }));
  return transport(`/v1/trpc/${procedure}?batch=1&input=${encoded}`, init);
}

export function trpcPost(
  procedure: string,
  input: unknown,
  init: RequestInit = {},
  transport = api,
): Promise<Response> {
  return transport(`/v1/trpc/${procedure}?batch=1`, {
    ...init,
    method: "POST",
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    body: JSON.stringify({ 0: input }),
  });
}

export async function readTrpcBatch(response: Response): Promise<unknown> {
  return response.json();
}

export async function trpcData(response: Response): Promise<unknown> {
  return response.json();
}

export async function trpcError(response: Response): Promise<unknown> {
  return response.json();
}

export function jsonRequest(body: unknown, headers: Record<string, string> = {}): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  };
}

export function mergeCookies(jar: Map<string, string>, res: Response): void {
  for (const line of res.headers.getSetCookie?.() ?? []) {
    const [pair] = line.split(";");
    if (!pair) continue;
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (value === "" || /max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
}

export function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

export interface SignedUpUser {
  email: string;
  password: string;
  userId: string;
  cookieJar: Map<string, string>;
}

/** Signs up through the Web entry (Better Auth email/password) and returns the cookie jar. */
export async function signUpWeb(
  email: string,
  password = "correct-horse-battery",
  name = "Test User",
): Promise<SignedUpUser> {
  const jar = new Map<string, string>();
  const res = await web(
    "/v1/auth/sign-up/email",
    jsonRequest({ email, password, name }, { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() }),
  );
  if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  mergeCookies(jar, res);
  const session = await web("/v1/auth/get-session", { headers: { cookie: cookieHeader(jar) } });
  const body = (await session.json()) as { user?: { id?: string } } | null;
  const userId = body?.user?.id;
  if (!userId) throw new Error("sign-up did not yield a session");
  return { email, password, userId, cookieJar: jar };
}

let ipCounter = 0;
export function uniqueIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 200) + 1}`;
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64Url(new Uint8Array(digest));
}

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64Url(buf);
}

export interface SeedFixtures {
  cityId: string;
  locationId: string;
  secondLocationId: string;
  tagId: string;
  tag2Id: string;
}

/** Inserts a Shenzhen region + published location + tags for activity tests. */
export async function seedCatalog(): Promise<SeedFixtures> {
  const db = testEnv.DB;
  const provinceId = crypto.randomUUID();
  const cityId = crypto.randomUUID();
  const locationId = crypto.randomUUID();
  const secondLocationId = crypto.randomUUID();
  const tagId = crypto.randomUUID();
  const tag2Id = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code) VALUES (?, NULL, 'province', '广东省', 'CN')",
      )
      .bind(provinceId),
    db
      .prepare(
        "INSERT INTO region (id, parent_id, level, name, country_code, timezone, center_latitude, center_longitude, service_enabled, is_hot, sort_order) VALUES (?, ?, 'city', '深圳市', 'CN', 'Asia/Shanghai', 22.5431, 114.0579, 1, 1, 1)",
      )
      .bind(cityId, provinceId),
    db
      .prepare(
        "INSERT INTO location (id, region_id, name, address, description, status, first_published_at) VALUES (?, ?, '南头古城', '深圳市南山区', '老城漫步', 'published', unixepoch() * 1000)",
      )
      .bind(locationId, cityId),
    db
      .prepare(
        "INSERT INTO location (id, region_id, name, address, description, status, first_published_at) VALUES (?, ?, '深圳湾公园', '深圳市南山区', '海滨栈道', 'published', unixepoch() * 1000)",
      )
      .bind(secondLocationId, cityId),
    db.prepare("INSERT INTO tag (id, name) VALUES (?, '看日落')").bind(tagId),
    db.prepare("INSERT INTO tag (id, name) VALUES (?, '老城漫步')").bind(tag2Id),
  ]);
  return { cityId, locationId, secondLocationId, tagId, tag2Id };
}

export interface BearerUser {
  userId: string;
  token: string;
  sessionId: string;
}

/**
 * Creates an active user with an opaque OAuth access token (the same shape the
 * oauth-provider plugin stores) so public API routes can be exercised directly.
 */
export async function createBearerUser(
  email: string,
  name = "Bearer User",
  verified = true,
): Promise<BearerUser> {
  const db = testEnv.DB;
  const userId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const now = Date.now();
  const token = randomToken();
  const hash = await sha256Base64Url(token);
  await db.batch([
    db.prepare(
      "INSERT OR IGNORE INTO oauth_client (id, client_id, name, redirect_uris, client_credentials_scopes, disabled, application_type, token_endpoint_auth_method, grant_types, response_types, require_pkce) VALUES ('client-test', 'gomate-native', 'GoMate', '[\"gomate-auth://auth/callback\"]', '[]', 0, 'native', 'none', '[\"authorization_code\",\"refresh_token\"]', '[\"code\"]', 1)",
    ),
    db
      .prepare(
        "INSERT INTO users (id, name, email, email_verified, role, status) VALUES (?, ?, ?, ?, 'user', 'active')",
      )
      .bind(userId, name, email, verified ? 1 : 0),
    db
      .prepare("INSERT INTO sessions (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)")
      .bind(sessionId, userId, randomToken(), now + 7 * 24 * 3600_000),
    db
      .prepare(
        "INSERT INTO oauth_access_token (id, token, client_id, session_id, user_id, expires_at, created_at, scopes) VALUES (?, ?, 'gomate-native', ?, ?, ?, ?, '[\"profile\",\"email\"]')",
      )
      .bind(crypto.randomUUID(), hash, sessionId, userId, now + 3600_000, now),
  ]);
  return { userId, token, sessionId };
}

export function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}
