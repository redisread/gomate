/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  bearer,
  cookieHeader,
  mergeCookies,
  randomToken,
  sha256Base64Url,
  signUpWeb,
  testEnv,
  trpcGet,
  web,
} from "./helpers";

const CLIENT_ID = "gomate-native";
const REDIRECT_URI = "gomate-auth://auth/callback";
const SCOPE = "profile email offline_access";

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
      JSON.stringify(["profile", "email", "offline_access"]),
      JSON.stringify(["authorization_code", "refresh_token"]),
      JSON.stringify(["code"]),
    )
    .run();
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
  id_token?: string;
}

async function authorizeAndExchange(email: string): Promise<{
  user: Awaited<ReturnType<typeof signUpWeb>>;
  tokens: TokenResponse;
  verifier: string;
}> {
  await seedNativeClient();
  const user = await signUpWeb(email);
  const verifier = randomToken(48);
  const challenge = await sha256Base64Url(verifier);
  const state = randomToken(12);
  const jar = new Map(user.cookieJar);

  const authorizeUrl = new URL(`${APP_ORIGIN}/v1/auth/oauth2/authorize`);
  authorizeUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  const authorizeRes = await web(`${authorizeUrl.pathname}${authorizeUrl.search}`, {
    headers: { cookie: cookieHeader(jar) },
  });
  mergeCookies(jar, authorizeRes);
  console.log("AUTHORIZE", authorizeRes.status, authorizeRes.headers.get("location"));
  expect(authorizeRes.status).toBe(302);
  const location = authorizeRes.headers.get("location") ?? "";
  const consentUrl = new URL(location, APP_ORIGIN);
  expect(consentUrl.pathname).toBe("/consent");
  const oauthQuery = consentUrl.search.replace(/^\?/, "");

  const consentRes = await web("/v1/auth/oauth2/consent", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP_ORIGIN,
      cookie: cookieHeader(jar),
    },
    body: JSON.stringify({ accept: true, oauth_query: oauthQuery }),
  });
  const consentBody = (await consentRes.json()) as {
    redirect?: boolean;
    url?: string;
    error?: string;
  };
  console.log("CONSENT", consentRes.status, JSON.stringify(consentBody));
  expect(consentRes.status).toBe(200);
  expect(consentBody.redirect).toBe(true);
  const callback = new URL(consentBody.url ?? "");
  expect(`${callback.protocol}//${callback.host}${callback.pathname}`).toBe(REDIRECT_URI);
  expect(callback.searchParams.get("state")).toBe(state);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();

  const tokenRes = await web(
    "/v1/auth/oauth2/token",
    formRequest({
      grant_type: "authorization_code",
      code: code ?? "",
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID,
      code_verifier: verifier,
    }),
  );
  const tokenText = await tokenRes.text();
  console.log("TOKEN", tokenRes.status, tokenText.slice(0, 260));
  expect(tokenRes.status).toBe(200);
  const tokens = JSON.parse(tokenText) as TokenResponse;
  return { user, tokens, verifier };
}

describe("OAuth 2.1 provider (opaque tokens, PKCE S256)", () => {
  it("runs authorize -> consent -> token -> public bearer -> refresh rotation -> revoke", async () => {
    const { user, tokens } = await authorizeAndExchange("oauth@example.com");
    expect(tokens.token_type.toLowerCase()).toBe("bearer");
    expect(tokens.expires_in).toBe(3600);
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.id_token).toBeUndefined();
    // Opaque: not a three-part JWT.
    expect(tokens.access_token.split(".").length).toBe(1);

    // D1 stores only the base64url(SHA-256(token)) digest.
    const stored = await testEnv.DB.prepare(
      "SELECT token, session_id, user_id, expires_at FROM oauth_access_token WHERE token = ?",
    )
      .bind(await sha256Base64Url(tokens.access_token))
      .first<{ token: string; session_id: string; user_id: string; expires_at: number }>();
    expect(stored).toBeTruthy();
    expect(stored?.token).not.toBe(tokens.access_token);
    expect(stored?.user_id).toBe(user.userId);
    expect(stored?.session_id).toBeTruthy();

    const refreshRow = await testEnv.DB.prepare(
      "SELECT id, token, user_id, expires_at FROM oauth_refresh_token WHERE token = ?",
    )
      .bind(await sha256Base64Url(tokens.refresh_token))
      .first<{ id: string; token: string; user_id: string; expires_at: number }>();
    expect(refreshRow).toBeTruthy();
    expect(refreshRow?.token).not.toBe(tokens.refresh_token);

    // Public API accepts the opaque bearer.
    const me = await trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ user_id: user.userId, email: "oauth@example.com" });

    const before = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM oauth_access_token").first();
    const beforeR = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM oauth_refresh_token",
    ).first();
    console.log("BEFORE_REFRESH", JSON.stringify(before), JSON.stringify(beforeR));
    // Refresh rotates: a new access + refresh pair is issued immediately.
    const refreshed = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      }),
    );
    const refreshedText = await refreshed.text();
    expect(refreshed.status).toBe(200);
    const next = JSON.parse(refreshedText) as Partial<TokenResponse>;
    expect(next.access_token).toBeTruthy();
    expect(next.refresh_token).toBeTruthy();
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect(next.access_token).not.toBe(tokens.access_token);

    const me2 = await trpcGet("me.get", null, { headers: bearer(next.access_token ?? "") });
    expect(me2.status).toBe(200);

    // Replaying the rotated (old) refresh token fails and, as reuse detection,
    // revokes the whole token family - including the freshly issued tokens.
    const replay = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: CLIENT_ID,
      }),
    );
    const replayText = await replay.text();
    expect(replay.status).toBe(400);
    expect((JSON.parse(replayText) as { error?: string }).error).toBe("invalid_grant");

    const afterReplay = await trpcGet("me.get", null, { headers: bearer(next.access_token ?? "") });
    expect(afterReplay.status).toBe(401);
  });

  it("revoke invalidates the access token on the very next request", async () => {
    const { tokens } = await authorizeAndExchange("revoke@example.com");
    const me = await trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect(me.status).toBe(200);

    const revoke = await web(
      "/v1/auth/oauth2/revoke",
      formRequest({ token: tokens.access_token, client_id: CLIENT_ID }),
    );
    expect(revoke.status).toBe(200);
    const afterRevoke = await trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect(afterRevoke.status).toBe(401);
  });

  it("rejects expired, revoked-session and disabled-client bearer tokens", async () => {
    const { tokens } = await authorizeAndExchange("checks@example.com");
    const hash = await sha256Base64Url(tokens.access_token);
    const me = () => trpcGet("me.get", null, { headers: bearer(tokens.access_token) });
    expect((await me()).status).toBe(200);

    // Expired access token.
    await testEnv.DB.prepare("UPDATE oauth_access_token SET expires_at = ? WHERE token = ?")
      .bind(Date.now() - 1000, hash)
      .run();
    expect((await me()).status).toBe(401);
    await testEnv.DB.prepare("UPDATE oauth_access_token SET expires_at = ? WHERE token = ?")
      .bind(Date.now() + 3600_000, hash)
      .run();

    // Session ended -> token no longer usable.
    const row = await testEnv.DB.prepare(
      "SELECT session_id FROM oauth_access_token WHERE token = ?",
    )
      .bind(hash)
      .first<{ session_id: string }>();
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?")
      .bind(Date.now() - 1000, row?.session_id ?? "")
      .run();
    expect((await me()).status).toBe(401);
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?")
      .bind(Date.now() + 3600_000, row?.session_id ?? "")
      .run();

    // Client disabled.
    await testEnv.DB.prepare("UPDATE oauth_client SET disabled = 1 WHERE client_id = ?")
      .bind(CLIENT_ID)
      .run();
    expect((await me()).status).toBe(401);
    await testEnv.DB.prepare("UPDATE oauth_client SET disabled = 0 WHERE client_id = ?")
      .bind(CLIENT_ID)
      .run();

    expect((await me()).status).toBe(200);
  });

  it("rejects a wrong PKCE verifier and a reused authorization code", async () => {
    await seedNativeClient();
    const user = await signUpWeb("pkce@example.com");
    const verifier = randomToken(48);
    const challenge = await sha256Base64Url(verifier);
    const jar = new Map(user.cookieJar);
    const query = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: SCOPE,
      state: "s1",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const authorizeRes = await web(`/v1/auth/oauth2/authorize?${query}`, {
      headers: { cookie: cookieHeader(jar) },
    });
    mergeCookies(jar, authorizeRes);
    const consentUrl = new URL(authorizeRes.headers.get("location") ?? "", APP_ORIGIN);
    const consentRes = await web("/v1/auth/oauth2/consent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: APP_ORIGIN,
        cookie: cookieHeader(jar),
      },
      body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
    });
    const { url } = (await consentRes.json()) as { url: string };
    const code = new URL(url).searchParams.get("code") ?? "";

    const wrongVerifier = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: randomToken(48),
      }),
    );
    const wrongText = await wrongVerifier.text();
    console.log("WRONG_VERIFIER", wrongVerifier.status, wrongText);
    expect(wrongVerifier.status).toBe(400);
    expect((JSON.parse(wrongText) as { error?: string }).error).toBe("invalid_grant");

    // A failed exchange must not consume... or does it? Record the actual code life cycle.
    const good = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
      }),
    );
    // Observed: a failed PKCE exchange does not consume the code, so the
    // legitimate exchange with the right verifier still succeeds...
    expect(good.status).toBe(200);

    // ...and the code is single-use afterwards.
    const reuse = await web(
      "/v1/auth/oauth2/token",
      formRequest({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
      }),
    );
    const reuseText = await reuse.text();
    expect(reuse.status).toBe(400);
    expect((JSON.parse(reuseText) as { error?: string }).error).toBe("invalid_grant");
  });

  it("rejects authorize for an unknown client or mismatched redirect_uri", async () => {
    await seedNativeClient();
    const user = await signUpWeb("badclient@example.com");
    const base = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: "https://evil.example/cb",
      scope: SCOPE,
      state: "s2",
      code_challenge: await sha256Base64Url(randomToken(32)),
      code_challenge_method: "S256",
    });
    const res = await web(`/v1/auth/oauth2/authorize?${base}`, {
      headers: { cookie: cookieHeader(user.cookieJar) },
    });
    console.log("BAD_REDIRECT", res.status, res.headers.get("location"));
    expect(res.status).toBe(302);
    const loc = res.headers.get("location") ?? "";
    expect(loc).toContain("/v1/auth/error");
    expect(loc).toContain("error=invalid_redirect");
    expect(loc.startsWith(REDIRECT_URI)).toBe(false);
  });

  it("reports userinfo behaviour without the openid scope", async () => {
    const { tokens } = await authorizeAndExchange("userinfo@example.com");
    const res = await web("/v1/auth/oauth2/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    // Observed: 400 {"error":"invalid_scope","error_description":"Missing required scope"}
    // because the client never requested the openid scope (contract §8).
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_scope" });
    if (res.status === 200) {
      const body = (await res.json()) as { sub?: string };
      expect(body.sub).toBeTruthy();
    }
  });
});
