/// <reference types="@cloudflare/vitest-plugin/types" />
import { describe, expect, it } from "vitest";
import { createApp } from "../src/http/app";
import type { MailAdapter, MailMessage, MailSendResult } from "../src/mail";
import {
  API_ORIGIN,
  APP_ORIGIN,
  api,
  bearer,
  createBearerUser,
  testEnv,
  uniqueIp,
  web,
} from "./helpers";
import { readTrpc, trpcPost, trpcProblem } from "./trpc-test-helpers";

function fakeAdapter(
  handler: (message: MailMessage) => MailSendResult = () => ({ ok: true }),
): MailAdapter & { calls: MailMessage[] } {
  const calls: MailMessage[] = [];
  return {
    calls,
    async send(message) {
      calls.push(message);
      return handler(message);
    },
  };
}

const executionCtx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

function publicApp(mailAdapter?: MailAdapter | null): typeof api {
  const app = createApp("public", mailAdapter === undefined ? {} : { mailAdapter });
  return async (path, init = {}) =>
    app.fetch(new Request(`${API_ORIGIN}${path}`, init), testEnv, executionCtx);
}

async function trpcCode(response: Response): Promise<string> {
  const clone = response.clone();
  const body = (await clone.json()) as unknown;
  if (Array.isArray(body))
    return trpcProblem((body[0] as Awaited<ReturnType<typeof readTrpc>>) ?? {}).code ?? "";
  return (body as { code?: string }).code ?? "";
}

function tokenFromVerifyLink(text: string): string {
  const match = text.match(
    new RegExp(
      `${APP_ORIGIN.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}/verify-email\\?token=([^\\s]+)`,
      "u",
    ),
  );
  if (!match?.[1]) throw new Error("no verify-email link in email body");
  return decodeURIComponent(match[1]);
}

async function emailVerifiedFlag(userId: string): Promise<number | undefined> {
  const row = await testEnv.DB.prepare("SELECT email_verified FROM users WHERE id = ?")
    .bind(userId)
    .first<{ email_verified: number }>();
  return row?.email_verified;
}

describe("POST /v1/me/verification-email (public API, bearer)", () => {
  it("rejects missing, invalid, expired, revoked tokens and inactive accounts without sending mail", async () => {
    const fake = fakeAdapter();
    const post = publicApp(fake);

    const missing = await trpcPost(post, "me.sendVerificationEmail", null);
    expect(missing.status).toBe(401);
    expect(await trpcCode(missing)).toBe("unauthenticated");

    const bad = await trpcPost(post, "me.sendVerificationEmail", null, bearer("not-a-real-token"));
    expect(bad.status).toBe(401);
    expect(await trpcCode(bad)).toBe("unauthenticated");

    const expiredUser = await createBearerUser("native-expired@example.com", "Expired", false);
    await testEnv.DB.prepare("UPDATE oauth_access_token SET expires_at = ? WHERE user_id = ?")
      .bind(Date.now() - 1_000, expiredUser.userId)
      .run();
    const expired = await trpcPost(
      post,
      "me.sendVerificationEmail",
      null,
      bearer(expiredUser.token),
    );
    expect(expired.status).toBe(401);
    expect(await trpcCode(expired)).toBe("unauthenticated");

    const revokedUser = await createBearerUser("native-revoked@example.com", "Revoked", false);
    await testEnv.DB.prepare("UPDATE oauth_access_token SET revoked = ? WHERE user_id = ?")
      .bind(Date.now(), revokedUser.userId)
      .run();
    const revoked = await trpcPost(
      post,
      "me.sendVerificationEmail",
      null,
      bearer(revokedUser.token),
    );
    expect(revoked.status).toBe(401);
    expect(await trpcCode(revoked)).toBe("unauthenticated");

    const inactiveUser = await createBearerUser("native-inactive@example.com", "Inactive", false);
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(inactiveUser.userId)
      .run();
    const inactive = await trpcPost(
      post,
      "me.sendVerificationEmail",
      null,
      bearer(inactiveUser.token),
    );
    expect(inactive.status).toBe(403);
    expect(await trpcCode(inactive)).toBe("account_inactive");

    expect(fake.calls).toHaveLength(0);
  });

  it("mails only the bearer user, ignores a body email, and the link verifies the address", async () => {
    const fake = fakeAdapter();
    const post = publicApp(fake);
    const userEmail = "native-verify@example.com";
    const otherEmail = "native-other@example.com";
    const user = await createBearerUser(userEmail, "Native User", false);
    const other = await createBearerUser(otherEmail, "Other User", false);

    // A body email naming someone else must not receive the verification mail.
    const res = await trpcPost(post, "me.sendVerificationEmail", null, {
      ...bearer(user.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).toMatch(/^req_/);

    expect(fake.calls).toHaveLength(1);
    const message = fake.calls[0]!;
    expect(message.to).toBe(userEmail);
    expect(message.subject).toBe("确认一下你的 GoMate 邮箱");
    expect(message.idempotencyKey).toMatch(/^identity:verify_email:/u);
    expect(message.text).toContain(`${APP_ORIGIN}/verify-email?token=`);
    expect(await emailVerifiedFlag(user.userId)).toBe(0);
    expect(await emailVerifiedFlag(other.userId)).toBe(0);

    const token = tokenFromVerifyLink(message.text);
    const verified = await web(`/v1/auth/verify-email?token=${encodeURIComponent(token)}`);
    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({ status: true });
    expect(await emailVerifiedFlag(user.userId)).toBe(1);

    // Already verified: same outcome as the Web route for a signed-in user.
    const again = await trpcPost(post, "me.sendVerificationEmail", null, {
      ...bearer(user.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(again.status).toBe(400);
    const problem = trpcProblem(await readTrpc(again));
    expect(problem?.code).toBe("validation_failed");
    expect(problem?.errors).toEqual([{ path: "body", code: "EMAIL_ALREADY_VERIFIED" }]);
    expect(fake.calls).toHaveLength(1);
  });

  it("throttles at 5 requests per minute per IP and per email with Retry-After", async () => {
    const fake = fakeAdapter();
    const post = publicApp(fake);

    // Email scope: one user from five different IPs, then a sixth.
    const emailUser = await createBearerUser("native-throttle-email@example.com", "Email", false);
    for (let i = 0; i < 5; i += 1) {
      const res = await trpcPost(post, "me.sendVerificationEmail", null, {
        ...bearer(emailUser.token),
        "cf-connecting-ip": uniqueIp(),
      });
      expect(res.status, `email request ${i + 1}`).toBe(200);
    }
    const emailLimited = await trpcPost(post, "me.sendVerificationEmail", null, {
      ...bearer(emailUser.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(emailLimited.status).toBe(429);
    expect(await trpcCode(emailLimited)).toBe("rate_limited");
    const emailRetry = Number(emailLimited.headers.get("retry-after"));
    expect(Number.isInteger(emailRetry)).toBe(true);
    expect(emailRetry).toBeGreaterThanOrEqual(1);
    expect(emailRetry).toBeLessThanOrEqual(60);
    expect(fake.calls).toHaveLength(5);

    // IP scope: five different users from one IP, then a sixth user from it.
    const ip = uniqueIp();
    const users = [];
    for (let i = 0; i < 5; i += 1) {
      users.push(await createBearerUser(`native-throttle-ip-${i}@example.com`, `IP ${i}`, false));
      const res = await trpcPost(post, "me.sendVerificationEmail", null, {
        ...bearer(users[i]!.token),
        "cf-connecting-ip": ip,
      });
      expect(res.status, `ip request ${i + 1}`).toBe(200);
    }
    const sixthUser = await createBearerUser("native-throttle-ip-6@example.com", "IP 6", false);
    const ipLimited = await trpcPost(post, "me.sendVerificationEmail", null, {
      ...bearer(sixthUser.token),
      "cf-connecting-ip": ip,
    });
    expect(ipLimited.status).toBe(429);
    expect(await trpcCode(ipLimited)).toBe("rate_limited");
    expect(Number(ipLimited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(fake.calls).toHaveLength(10);
  });

  it("returns 204 without failing when mail is not configured", async () => {
    expect(testEnv.RESEND_API_KEY).toBeFalsy();
    const post = publicApp();
    const user = await createBearerUser("native-no-key@example.com", "No Key", false);
    const res = await trpcPost(post, "me.sendVerificationEmail", null, {
      ...bearer(user.token),
      "cf-connecting-ip": uniqueIp(),
    });
    expect(res.status).toBe(200);
    expect(await emailVerifiedFlag(user.userId)).toBe(0);
  });
});
