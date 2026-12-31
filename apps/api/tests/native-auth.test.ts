/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  api,
  bearer,
  jsonRequest,
  sha256Base64Url,
  signUpWeb,
  testEnv,
  trpcGet,
  uniqueIp,
  web,
} from "./helpers";

const CLIENT_ID = "gomate-native";
const REDIRECT_URI = "gomate-auth://auth/callback";
const NATIVE_SCOPES = ["profile", "email", "offline_access"];
const PASSWORD = "correct-horse-battery";

async function seedNativeClient(): Promise<void> {
  await testEnv.DB.prepare(
    `INSERT OR IGNORE INTO oauth_client
      (id, client_id, name, redirect_uris, client_credentials_scopes, disabled, scopes,
       application_type, token_endpoint_auth_method, grant_types, response_types, require_pkce)
     VALUES ('client-native', ?, 'GoMate', ?, '[]', 0, ?, 'native', 'none', ?, ?, 1)`,
  )
    .bind(
      CLIENT_ID,
      JSON.stringify([REDIRECT_URI]),
      JSON.stringify(NATIVE_SCOPES),
      JSON.stringify(["authorization_code", "refresh_token"]),
      JSON.stringify(["code"]),
    )
    .run();
}

function nativeSignIn(email: string, password: string, ip = uniqueIp()): Promise<Response> {
  return api(
    "/v1/auth/native/sign-in",
    jsonRequest({ email, password }, { "cf-connecting-ip": ip, "user-agent": "GoMate Test" }),
  );
}

function nativeSignUp(email: string, password: string, ip = uniqueIp()): Promise<Response> {
  return api(
    "/v1/auth/native/sign-up",
    jsonRequest({ email, password }, { "cf-connecting-ip": ip, "user-agent": "GoMate Test" }),
  );
}

function formRequest(fields: Record<string, string>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  };
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

async function tokenRows(): Promise<{ access: number; refresh: number }> {
  const access = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM oauth_access_token").first<{
    n: number;
  }>();
  const refresh = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM oauth_refresh_token").first<{
    n: number;
  }>();
  return { access: access?.n ?? 0, refresh: refresh?.n ?? 0 };
}

describe("native in-app auth on the public API entry (contract §8)", () => {
  it("sign-up issues opaque tokens bound to one session; bearer, refresh rotation and revoke work unchanged", async () => {
    await seedNativeClient();
    const email = "native-signup@example.com";
    const res = await nativeSignUp(email, PASSWORD);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).toMatch(/^req_/);
    // No browser cookie is ever set on the public entry.
    expect(res.headers.getSetCookie()).toEqual([]);

    const tokens = (await res.json()) as TokenResponse;
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBe(3600);
    expect(tokens.scope).toBe(NATIVE_SCOPES.join(" "));
    expect(tokens.access_token).toMatch(/^[A-Za-z]{32}$/u);
    expect(tokens.refresh_token).toMatch(/^[A-Za-z]{32}$/u);
    expect(tokens.access_token).not.toBe(tokens.refresh_token);

    // Better Auth created the user with the same rules as the Web form.
    const user = await testEnv.DB.prepare(
      "SELECT id, name, email, email_verified, role, status FROM users WHERE email = ?",
    )
      .bind(email)
      .first<{
        id: string;
        name: string;
        email: string;
        email_verified: number;
        role: string;
        status: string;
      }>();
    expect(user).toEqual({
      id: expect.any(String),
      name: "native-signup",
      email,
      email_verified: 0,
      role: "user",
      status: "active",
    });
    const account = await testEnv.DB.prepare(
      "SELECT issuer, provider_id, password FROM accounts WHERE user_id = ?",
    )
      .bind(user?.id)
      .first<{ issuer: string; provider_id: string; password: string }>();
    expect(account?.issuer).toBe("local:credential");
    expect(account?.provider_id).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(PASSWORD);

    const sessions = await testEnv.DB.prepare(
      "SELECT id, token, created_at, expires_at FROM sessions WHERE user_id = ?",
    )
      .bind(user?.id)
      .all<{ id: string; token: string; created_at: number; expires_at: number }>();
    expect(sessions.results).toHaveLength(1);
    const session = sessions.results[0]!;

    // D1 stores only base64url(SHA-256(token)), never the raw token.
    const accessHash = await sha256Base64Url(tokens.access_token);
    const refreshHash = await sha256Base64Url(tokens.refresh_token);
    const now = Date.now();
    const refreshRow = await testEnv.DB.prepare(
      `SELECT id, token, client_id, session_id, user_id, expires_at, created_at, revoked, auth_time, scopes
         FROM oauth_refresh_token WHERE token = ?`,
    )
      .bind(refreshHash)
      .first<{
        id: string;
        token: string;
        client_id: string;
        session_id: string;
        user_id: string;
        expires_at: number;
        created_at: number;
        revoked: number | null;
        auth_time: number;
        scopes: string;
      }>();
    expect(refreshRow).toBeTruthy();
    expect(refreshRow?.token).toBe(refreshHash);
    expect(refreshRow?.token).not.toBe(tokens.refresh_token);
    expect(refreshRow?.client_id).toBe(CLIENT_ID);
    expect(refreshRow?.session_id).toBe(session.id);
    expect(refreshRow?.user_id).toBe(user?.id);
    expect(refreshRow?.revoked).toBeNull();
    expect(refreshRow?.auth_time).toBe(session.created_at);
    expect(JSON.parse(refreshRow?.scopes ?? "null")).toEqual(NATIVE_SCOPES);
    expect(refreshRow?.expires_at).toBeGreaterThan(now + 29 * 24 * 3600_000);

    const accessRow = await testEnv.DB.prepare(
      `SELECT client_id, session_id, user_id, refresh_id, expires_at, revoked, scopes
         FROM oauth_access_token WHERE token = ?`,
    )
      .bind(accessHash)
      .first<{
        client_id: string;
        session_id: string;
        user_id: string;
        refresh_id: string;
        expires_at: number;
        revoked: number | null;
        scopes: string;
      }>();
    expect(accessRow).toBeTruthy();
    expect(accessRow?.client_id).toBe(CLIENT_ID);
    expect(accessRow?.session_id).toBe(session.id);
    expect(accessRow?.user_id).toBe(user?.id);
    expect(accessRow?.refresh_id).toBe(refreshRow?.id);
    expect(accessRow?.revoked).toBeNull();
    expect(JSON.parse(accessRow?.scopes ?? "null")).toEqual(NATIVE_SCOPES);
    expect(accessRow?.expires_at).toBeGreaterThan(now);
    // Raw tokens never appear in D1.
    const rawLeak = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM oauth_access_token WHERE token = ?",
    )
      .bind(tokens.access_token)
      .first<{ n: number }>();
    expect(rawLeak?.n).toBe(0);

    // Bearer works on the public API.
    const me = await trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user_id: user?.id, email, status: "active" });

    // Existing refresh grant rotates the pair; replaying the old refresh token
    // revokes the whole family (unchanged plugin behaviour).
    const refreshed = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      }),
    );
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as Partial<TokenResponse>;
    expect(next.access_token).toBeTruthy();
    expect(next.refresh_token).toBeTruthy();
    expect(next.access_token).not.toBe(tokens.access_token);
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect(next.token_type?.toLowerCase()).toBe("bearer");
    expect(next.scope).toBe(NATIVE_SCOPES.join(" "));
    const me2 = await trpcGet("me.get", null, { headers: bearer(next.access_token ?? "") });
    expect(me2.status).toBe(200);

    const replay = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      }),
    );
    expect(replay.status).toBe(400);
    expect((await replay.json()) as { error?: string }).toMatchObject({ error: "invalid_grant" });
    expect(
      (await trpcGet("me.get", null, { headers: bearer(next.access_token ?? "") })).status,
    ).toBe(401);

    // A fresh sign-in gets a new token pair; revoke kills it on the next request.
    const again = await nativeSignIn(email, PASSWORD);
    expect(again.status).toBe(200);
    const second = (await again.json()) as TokenResponse;
    expect(second.access_token).not.toBe(tokens.access_token);
    expect((await trpcGet("me.get", null, { headers: bearer(second.access_token) })).status).toBe(
      200,
    );
    const revoke = await web(
      "/v1/auth/oauth2/revoke",
      formRequest({ token: second.access_token, client_id: CLIENT_ID }),
    );
    expect(revoke.status).toBe(200);
    expect((await trpcGet("me.get", null, { headers: bearer(second.access_token) })).status).toBe(
      401,
    );
  });

  it("sign-in works for an existing account; wrong password and unknown email answer invalid_credentials", async () => {
    await seedNativeClient();
    const email = "native-signin@example.com";
    const webUser = await signUpWeb(email, "the-right-password");

    const res = await nativeSignIn(email, "the-right-password");
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as TokenResponse;
    expect(tokens.access_token).toMatch(/^[A-Za-z]{32}$/u);
    const me = await trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user_id: webUser.userId, email });

    const tokensBefore = await tokenRows();
    const wrongPassword = await nativeSignIn(email, "the-wrong-password");
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.headers.get("content-type")).toContain("application/problem+json");
    expect(await wrongPassword.json()).toMatchObject({
      code: "invalid_credentials",
      status: 400,
    });

    const unknown = await nativeSignIn("nobody@example.com", "the-right-password");
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ code: "invalid_credentials", status: 400 });
    // Failed attempts never issue tokens.
    expect(await tokenRows()).toEqual(tokensBefore);

    for (const body of [
      { email, password: "x".repeat(129) },
      { email: "not-an-email", password: "the-right-password" },
      { email, password: "the-right-password", extra: true },
    ]) {
      const res2 = await api(
        "/v1/auth/native/sign-in",
        jsonRequest(body, { "cf-connecting-ip": uniqueIp() }),
      );
      expect(res2.status).toBe(400);
      const problem = (await res2.json()) as { code: string; errors?: unknown[] };
      expect(problem.code).toBe("validation_failed");
      expect(Array.isArray(problem.errors)).toBe(true);
    }
  });

  it("rejects duplicate email, weak password and suspended accounts without issuing tokens", async () => {
    await seedNativeClient();

    const first = await nativeSignUp("native-dup@example.com", PASSWORD);
    expect(first.status).toBe(200);

    const dup = await nativeSignUp("native-dup@example.com", "another-password");
    expect(dup.status).toBe(409);
    expect(dup.headers.get("content-type")).toContain("application/problem+json");
    expect(await dup.json()).toMatchObject({ code: "email_taken", status: 409 });
    const dupUsers = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?")
      .bind("native-dup@example.com")
      .first<{ n: number }>();
    expect(dupUsers?.n).toBe(1);

    const tokensBeforeWeak = await tokenRows();
    const weak = await nativeSignUp("native-weak@example.com", "short");
    expect(weak.status).toBe(400);
    const weakBody = (await weak.json()) as {
      code: string;
      errors?: { path: string; code: string }[];
    };
    expect(weakBody.code).toBe("validation_failed");
    expect(weakBody.errors?.[0]?.path).toBe("password");
    const weakUsers = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?")
      .bind("native-weak@example.com")
      .first<{ n: number }>();
    expect(weakUsers?.n).toBe(0);
    expect(await tokenRows()).toEqual(tokensBeforeWeak);

    // Suspended account: Better Auth refuses the session (hook), no token row
    // and no new session is created.
    const suspended = await signUpWeb("native-suspended@example.com", "the-right-password");
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(suspended.userId)
      .run();
    const sessionsBefore = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?",
    )
      .bind(suspended.userId)
      .first<{ n: number }>();
    const tokensBefore = await tokenRows();
    const inactive = await nativeSignIn("native-suspended@example.com", "the-right-password");
    expect(inactive.status).toBe(403);
    expect(inactive.headers.get("content-type")).toContain("application/problem+json");
    expect(await inactive.json()).toMatchObject({ code: "account_inactive", status: 403 });
    const sessionsAfter = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?",
    )
      .bind(suspended.userId)
      .first<{ n: number }>();
    expect(sessionsAfter?.n).toBe(sessionsBefore?.n);
    expect(await tokenRows()).toEqual(tokensBefore);
  });

  it("throttles sign-in 5/min and sign-up 3/min per IP and email before Better Auth runs", async () => {
    await seedNativeClient();
    const email = "native-throttle@example.com";
    await signUpWeb(email, "the-right-password");

    const ip = uniqueIp();
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await nativeSignIn(email, "the-wrong-password", ip);
      statuses.push(res.status);
      expect(((await res.json()) as { code: string }).code).toBe("invalid_credentials");
    }
    expect(statuses).toEqual([400, 400, 400, 400, 400]);

    const limited = await nativeSignIn(email, "the-wrong-password", ip);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("content-type")).toContain("application/problem+json");
    expect(await limited.json()).toMatchObject({ code: "rate_limited", status: 429 });
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);

    // Same email from another IP is also throttled (email scope).
    const otherIp = await nativeSignIn(email, "the-right-password", uniqueIp());
    expect(otherIp.status).toBe(429);
    expect(((await otherIp.json()) as { code: string }).code).toBe("rate_limited");

    // Sign-up: 3 allowed per window, the 4th is 429.
    const signUpEmail = "native-throttle-signup@example.com";
    const signUpIp = uniqueIp();
    const signUpStatuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await nativeSignUp(signUpEmail, PASSWORD, signUpIp);
      signUpStatuses.push(res.status);
      if (res.status === 429) {
        expect(await res.json()).toMatchObject({ code: "rate_limited", status: 429 });
        expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
      }
    }
    expect(signUpStatuses).toEqual([200, 409, 409, 429]);
  });

  it("keeps the rest of /v1/auth/* closed on the public entry and the native routes off the web entry", async () => {
    await seedNativeClient();
    for (const [method, path] of [
      ["POST", "/v1/auth/sign-in/email"],
      ["POST", "/v1/auth/sign-up/email"],
      ["GET", "/v1/auth/get-session"],
      ["POST", "/v1/auth/native/reset"],
      ["GET", "/v1/auth/native/sign-in"],
    ] as const) {
      const init: RequestInit =
        method === "POST"
          ? jsonRequest({ email: "a@example.com", password: PASSWORD }, { origin: APP_ORIGIN })
          : { method, headers: { origin: APP_ORIGIN } };
      const res = await api(path, init);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(((await res.json()) as { code: string }).code).toBe("not_found");
    }

    // The Web entry keeps its Origin rule and never serves the native routes.
    const withOrigin = await web(
      "/v1/auth/native/sign-up",
      jsonRequest({ email: "native-web@example.com", password: PASSWORD }, { origin: APP_ORIGIN }),
    );
    expect(withOrigin.status).toBe(404);
    expect(((await withOrigin.json()) as { code: string }).code).toBe("not_found");
    const withoutOrigin = await web(
      "/v1/auth/native/sign-up",
      jsonRequest({ email: "native-web@example.com", password: PASSWORD }),
    );
    expect(withoutOrigin.status).toBe(403);
    expect(((await withoutOrigin.json()) as { code: string }).code).toBe("origin_not_allowed");

    const users = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{
      n: number;
    }>();
    expect(users?.n).toBe(0);
    expect(await tokenRows()).toEqual({ access: 0, refresh: 0 });
  });
});
