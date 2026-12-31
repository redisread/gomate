/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  API_ORIGIN,
  APP_ORIGIN,
  api,
  bearer,
  cookieHeader,
  createBearerUser,
  jsonRequest,
  mergeCookies,
  signUpWeb,
  testEnv,
  web,
} from "./helpers";
import { readTrpc, trpcData, trpcGet, trpcProblem } from "./trpc-test-helpers";

async function trpcBody<T>(response: Response): Promise<T> {
  return trpcData<T>(await readTrpc(response));
}

async function trpcCode(response: Response): Promise<string> {
  return trpcProblem(await readTrpc(response))?.code ?? "";
}

describe("public API entry", () => {
  it("serves /healthz with request id", async () => {
    const res = await api("/healthz", { headers: { "x-request-id": "req_client_supplied" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBe("req_client_supplied");
    expect(await res.json()).toEqual({
      ok: true,
      service: "gomate-v2-api",
      environment: testEnv.ENVIRONMENT ?? "unknown",
      version: "dev",
      commit: "unknown",
    });
  });

  it("generates a request id when none is supplied", async () => {
    const res = await api("/healthz");
    expect(res.headers.get("x-request-id")).toMatch(/^req_/);
  });

  it("sets Cache-Control: no-store on non-cacheable /v1 responses", async () => {
    for (const path of ["/v1", "/v1/", "/v1/does-not-exist"]) {
      const res = await api(path);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    const me = await trpcGet(api, "me.get");
    expect(me.headers.get("cache-control")).toBe("no-store");
    const viaWeb = await web("/v1");
    expect(viaWeb.status).toBe(404);
    expect(viaWeb.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 404 Problem Details for unknown routes", async () => {
    const res = await api("/v1/nope");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    const body = (await res.json()) as { code: string; request_id: string; type: string };
    expect(body.code).toBe("not_found");
    expect(body.type).toBe("urn:gomate:problem:not_found");
    expect(body.request_id).toBe(res.headers.get("x-request-id"));
  });

  it("never exposes Better Auth routes (contract §0.1/§8)", async () => {
    for (const [method, path] of [
      ["POST", "/v1/auth/sign-up/email"],
      ["POST", "/v1/auth/sign-in/email"],
      ["GET", "/v1/auth/get-session"],
      ["GET", "/v1/auth/oauth2/authorize"],
      ["POST", "/v1/auth/oauth2/token"],
      ["POST", "/v1/auth/oauth2/consent"],
    ] as const) {
      const res = await api(path, { method, headers: { origin: APP_ORIGIN } });
      expect(res.status, `${method} ${path}`).toBe(404);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("not_found");
    }
    const count = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{
      n: number;
    }>();
    expect(count?.n).toBe(0);
  });

  it("does not accept a browser session cookie on the public entry", async () => {
    const user = await signUpWeb("cookie-only@example.com");
    const cookie = cookieHeader(user.cookieJar);
    const res = await trpcGet(api, "me.get", null, { cookie });
    expect(res.status).toBe(401);
    expect(await trpcCode(res)).toBe("unauthenticated");
  });

  it("requires a bearer token for private routes", async () => {
    const res = await trpcGet(api, "me.get");
    expect(res.status).toBe(401);
    expect(await trpcCode(res)).toBe("unauthenticated");

    const bad = await trpcGet(api, "me.get", null, bearer("not-a-real-token"));
    expect(bad.status).toBe(401);

    const user = await createBearerUser("bearer@example.com", "Bearer User");
    const ok = await trpcGet(api, "me.get", null, bearer(user.token));
    expect(ok.status).toBe(200);
    expect(await trpcBody(ok)).toMatchObject({
      user_id: user.userId,
      name: "Bearer User",
      status: "active",
    });
  });
});

describe("web service-binding entry", () => {
  it("rejects cookie-dependent writes without the app Origin", async () => {
    const missing = await web(
      "/v1/auth/sign-up/email",
      jsonRequest({ email: "a@example.com", password: "password123", name: "A" }),
    );
    expect(missing.status).toBe(403);
    const body = (await missing.json()) as { code: string };
    expect(body.code).toBe("origin_not_allowed");

    const wrong = await web(
      "/v1/auth/sign-up/email",
      jsonRequest(
        { email: "a@example.com", password: "password123", name: "A" },
        { origin: "https://evil.example" },
      ),
    );
    expect(wrong.status).toBe(403);
    expect(((await wrong.json()) as { code: string }).code).toBe("origin_not_allowed");
  });

  it("lets reads through without an Origin header", async () => {
    const res = await trpcGet(web, "catalog.cities");
    expect(res.status).toBe(200);
    expect(await trpcBody(res)).toEqual({ items: [] });
  });

  it("exempts oauth2 token/revoke from the Origin check (RFC 6749 error body)", async () => {
    const res = await web("/v1/auth/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: "x",
        client_id: "nope",
      }).toString(),
    });
    expect(res.status).not.toBe(403);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as { error?: string; code?: string };
    expect(typeof body.error).toBe("string");
    expect(body.code).toBeUndefined();
  });

  it("sets a host-only HttpOnly Secure SameSite=Lax session cookie on sign-up", async () => {
    const res = await web(
      "/v1/auth/sign-up/email",
      jsonRequest(
        { email: "cookie@example.com", password: "password123", name: "Cookie" },
        { origin: APP_ORIGIN },
      ),
    );
    expect(res.status).toBe(200);
    const setCookies = res.headers.getSetCookie();
    const sessionCookie = setCookies.find((line) =>
      /(?:^|;)__Secure-better-auth\.session_token=/.test(`;${line}`),
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/Secure/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
    expect(sessionCookie).not.toMatch(/Domain=/i);
    expect(sessionCookie).toMatch(/Path=\//);

    const jar = new Map<string, string>();
    mergeCookies(jar, res);
    const me = await trpcGet(web, "me.get", null, { cookie: cookieHeader(jar) });
    expect(me.status).toBe(200);
    expect(await trpcBody(me)).toMatchObject({
      email: "cookie@example.com",
      role: "user",
      status: "active",
    });
  });

  it("does not accept a bearer token on the web entry", async () => {
    const user = await createBearerUser("bearer-web@example.com");
    const res = await trpcGet(web, "me.get", null, bearer(user.token));
    expect(res.status).toBe(401);
  });

  it("serves OAuth authorization-server discovery at both well-known paths", async () => {
    const a = await web("/v1/auth/.well-known/oauth-authorization-server");
    const b = await web("/.well-known/oauth-authorization-server/v1/auth");
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const meta = (await a.json()) as Record<string, unknown>;
    expect(await b.json()).toEqual(meta);
    expect(meta.issuer).toBe(`${APP_ORIGIN}/v1/auth`);
    expect(meta.authorization_endpoint).toBe(`${APP_ORIGIN}/v1/auth/oauth2/authorize`);
    expect(meta.token_endpoint).toBe(`${APP_ORIGIN}/v1/auth/oauth2/token`);
    expect(meta.revocation_endpoint).toBe(`${APP_ORIGIN}/v1/auth/oauth2/revoke`);
    expect(meta.code_challenge_methods_supported).toContain("S256");
    expect(meta.scopes_supported).toEqual(
      expect.arrayContaining(["profile", "email", "offline_access"]),
    );
    expect(meta.response_types_supported).toContain("code");
    // No openid -> opaque tokens: no id_token signing advertised.
    expect(meta.id_token_signing_alg_values_supported).toBeUndefined();
  });

  it("is the only entry that exposes discovery from the API origin", async () => {
    const res = await api("/.well-known/oauth-authorization-server/v1/auth");
    expect(res.status).toBe(200);
    const meta = (await res.json()) as { issuer: string; token_endpoint: string };
    // Even on the API entry, issuer/endpoints stay on the app origin.
    expect(meta.issuer).toBe(`${APP_ORIGIN}/v1/auth`);
    expect(meta.token_endpoint.startsWith(APP_ORIGIN)).toBe(true);
    expect(meta.token_endpoint.startsWith(API_ORIGIN)).toBe(false);
  });
});
