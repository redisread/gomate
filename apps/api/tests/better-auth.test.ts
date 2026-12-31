/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  api,
  bearer,
  cookieHeader,
  createBearerUser,
  jsonRequest,
  mergeCookies,
  signUpWeb,
  testEnv,
  uniqueIp,
  web,
} from "./helpers";

describe("Better Auth email/password on Workers", () => {
  it("sign-up creates user, credential account and session rows", async () => {
    const user = await signUpWeb("rows@example.com", "correct-horse-battery", "林默");
    const row = await testEnv.DB.prepare(
      "SELECT id, name, email, email_verified, role, status FROM users WHERE id = ?",
    )
      .bind(user.userId)
      .first<Record<string, unknown>>();
    expect(row).toEqual({
      id: user.userId,
      name: "林默",
      email: "rows@example.com",
      email_verified: 0,
      role: "user",
      status: "active",
    });

    const account = await testEnv.DB.prepare(
      "SELECT issuer, account_id, provider_id, password FROM accounts WHERE user_id = ?",
    )
      .bind(user.userId)
      .first<{ issuer: string; account_id: string; provider_id: string; password: string }>();
    expect(account?.issuer).toBe("local:credential");
    expect(account?.account_id).toBe(user.userId);
    expect(account?.provider_id).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain("correct-horse-battery");

    const sessions = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?",
    )
      .bind(user.userId)
      .first<{ n: number }>();
    expect(sessions?.n).toBe(1);
  });

  it("rejects a duplicate email and reports the Better Auth error shape", async () => {
    await signUpWeb("dup@example.com");
    const res = await web(
      "/v1/auth/sign-up/email",
      jsonRequest(
        { email: "dup@example.com", password: "another-password", name: "Dup" },
        { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() },
      ),
    );
    // Better Auth natively answers 422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL;
    // the adapter maps it to the contract code (email_taken, 409).
    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(await res.json()).toMatchObject({ code: "email_taken", status: 409 });
  });

  it("rejects a wrong password without distinguishing email vs password", async () => {
    await signUpWeb("wrongpw@example.com", "the-right-password");
    const res = await web(
      "/v1/auth/sign-in/email",
      jsonRequest(
        { email: "wrongpw@example.com", password: "the-wrong-password" },
        { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() },
      ),
    );
    // Better Auth natively answers 401 INVALID_EMAIL_OR_PASSWORD (one message
    // for unknown email and wrong password); mapped to invalid_credentials 400.
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "invalid_credentials", status: 400 });
  });

  it("rate limits sign-in attempts per IP (custom rule 5/min)", async () => {
    await signUpWeb("ratelimit@example.com", "the-right-password");
    const ip = uniqueIp();
    const statuses: number[] = [];
    let last: Response | undefined;
    for (let i = 0; i < 6; i += 1) {
      last = await web(
        "/v1/auth/sign-in/email",
        jsonRequest(
          { email: "ratelimit@example.com", password: "the-right-password" },
          { origin: APP_ORIGIN, "cf-connecting-ip": ip },
        ),
      );
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses[5]).toBe(429);
    expect(last?.headers.get("content-type")).toContain("application/problem+json");
    expect(await last?.json()).toMatchObject({ code: "rate_limited", status: 429 });
    expect(Number(last?.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("sign-out clears the session row and cookie, and the old cookie stops working", async () => {
    const user = await signUpWeb("signout@example.com");
    const before = await web("/v1/trpc/me.get", {
      headers: { cookie: cookieHeader(user.cookieJar) },
    });
    expect(before.status).toBe(200);

    const res = await web(
      "/v1/auth/sign-out",
      jsonRequest({}, { origin: APP_ORIGIN, cookie: cookieHeader(user.cookieJar) }),
    );
    expect(res.status).toBe(200);
    const cleared = res.headers.getSetCookie().filter((line) => line.includes("Max-Age=0"));
    expect(cleared.length).toBeGreaterThan(0);
    mergeCookies(user.cookieJar, res);

    const after = await web("/v1/trpc/me.get", {
      headers: { cookie: cookieHeader(user.cookieJar) },
    });
    expect(after.status).toBe(401);
    const sessions = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?",
    )
      .bind(user.userId)
      .first<{ n: number }>();
    expect(sessions?.n).toBe(0);
  });

  it("rejects an inactive account on the next request and blocks new sessions", async () => {
    const user = await signUpWeb("suspended@example.com", "the-right-password");
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(user.userId)
      .run();

    const me = await web("/v1/trpc/me.get", { headers: { cookie: cookieHeader(user.cookieJar) } });
    expect(me.status).toBe(403);
    expect(((await me.json()) as { code: string }).code).toBe("account_inactive");

    const signIn = await web(
      "/v1/auth/sign-in/email",
      jsonRequest(
        { email: "suspended@example.com", password: "the-right-password" },
        { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() },
      ),
    );
    expect(signIn.status).toBe(403);
    expect(await signIn.json()).toMatchObject({ code: "account_inactive" });
    const sessions = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?",
    )
      .bind(user.userId)
      .first<{ n: number }>();
    expect(sessions?.n).toBe(1);
  });

  it("rejects a bearer token when the account becomes inactive", async () => {
    const user = await createBearerUser("bearer-suspended@example.com");
    await testEnv.DB.prepare("UPDATE users SET status = 'banned' WHERE id = ?")
      .bind(user.userId)
      .run();
    const res = await api("/v1/trpc/me.get", { headers: bearer(user.token) });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("account_inactive");
  });

  it("PATCH /v1/trpc/me.get validates and updates the profile", async () => {
    const user = await signUpWeb("profile@example.com");
    const cookie = cookieHeader(user.cookieJar);
    const patched = await web("/v1/trpc/me.get", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: APP_ORIGIN, cookie },
      body: JSON.stringify({ nickname: "  林默  ", bio: "周末喜欢走老城。", gender: "male" }),
    });
    expect(patched.status).toBe(200);
    expect(await patched.json()).toMatchObject({
      nickname: "林默",
      bio: "周末喜欢走老城。",
      gender: "male",
    });

    const invalid = await web("/v1/trpc/me.get", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: APP_ORIGIN, cookie },
      body: JSON.stringify({ nickname: "" }),
    });
    expect(invalid.status).toBe(400);
    expect(((await invalid.json()) as { code: string }).code).toBe("validation_failed");
  });
});
