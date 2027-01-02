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
import { readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

const DEFAULT_APPEARANCE = { mode: "system" };

function patchWeb(cookie: string, body: Record<string, unknown>): Promise<Response> {
  return trpcPost(web, "me.patch", body, { origin: APP_ORIGIN, cookie });
}

async function trpcBody<T>(response: Response): Promise<T> {
  return trpcData<T>(await readTrpc(response));
}

let badCase = 0;

async function rawExtra(userId: string): Promise<string | null> {
  const row = await testEnv.DB.prepare("SELECT extra FROM users WHERE id = ?")
    .bind(userId)
    .first<{ extra: string | null }>();
  return row?.extra ?? null;
}

describe("GET/PATCH /v1/me appearance", () => {
  it("returns the default mode for a new user without writing users.extra", async () => {
    const user = await signUpWeb("appearance-default@example.com");
    const res = await trpcGet(web, "me.get", null, { cookie: cookieHeader(user.cookieJar) });
    expect(res.status).toBe(200);
    expect(await trpcBody(res)).toMatchObject({ appearance: DEFAULT_APPEARANCE });
    expect(await rawExtra(user.userId)).toBe("{}");
  });

  it("replaces and persists the mode-only appearance object", async () => {
    const user = await signUpWeb("appearance-patch@example.com");
    const cookie = cookieHeader(user.cookieJar);

    const first = await patchWeb(cookie, { appearance: { mode: "dark" } });
    expect(first.status).toBe(200);
    expect((await trpcBody<{ appearance: Record<string, unknown> }>(first)).appearance).toEqual({
      mode: "dark",
    });

    const second = await patchWeb(cookie, { appearance: { mode: "light" } });
    expect(second.status).toBe(200);
    expect(await trpcBody(second)).toMatchObject({ appearance: { mode: "light" } });

    const profileOnly = await patchWeb(cookie, { nickname: "  小海  " });
    expect(profileOnly.status).toBe(200);
    expect(await trpcBody(profileOnly)).toMatchObject({
      nickname: "小海",
      appearance: { mode: "light" },
    });
  });

  it.each([
    ["missing mode", { appearance: {} }],
    ["unknown key in appearance", { appearance: { mode: "dark", extra: true } }],
    ["invalid mode", { appearance: { mode: "dim" } }],
    ["appearance string", { appearance: "dark" }],
    ["appearance null", { appearance: null }],
    ["appearance array", { appearance: [] }],
    ["unknown top-level field", { appearance: { mode: "dark" }, unknown: true }],
  ])("rejects %s with validation_failed and does not write", async (_label, body) => {
    badCase += 1;
    const user = await signUpWeb(`appearance-bad-${badCase}@example.com`);
    const res = await patchWeb(cookieHeader(user.cookieJar), body as Record<string, unknown>);
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(trpcProblem(await readTrpc(res))).toMatchObject({
      code: "validation_failed",
      httpStatus: 400,
    });
    expect(await rawExtra(user.userId)).toBe("{}");
  });

  it("preserves other keys in users.extra across appearance patches", async () => {
    const user = await signUpWeb("appearance-extra@example.com");
    const cookie = cookieHeader(user.cookieJar);
    await testEnv.DB.prepare("UPDATE users SET extra = ? WHERE id = ?")
      .bind(JSON.stringify({ legacy_flag: true, nested: { k: 1 } }), user.userId)
      .run();

    const patched = await patchWeb(cookie, { appearance: { mode: "dark" } });
    expect(patched.status).toBe(200);
    const stored = JSON.parse((await rawExtra(user.userId)) ?? "{}") as Record<string, unknown>;
    expect(stored).toEqual({
      legacy_flag: true,
      nested: { k: 1 },
      appearance: { mode: "dark" },
    });
  });

  it("normalizes legacy stored values without failing the request", async () => {
    const user = await signUpWeb("appearance-dirty@example.com");
    const cookie = cookieHeader(user.cookieJar);
    const cases: Array<[string, { mode: string }]> = [
      ['{"appearance":"oops"}', { mode: "system" }],
      [JSON.stringify({ appearance: { mode: "dark", old_key: true } }), { mode: "dark" }],
      [JSON.stringify({ appearance: { mode: "dim" } }), { mode: "system" }],
      [JSON.stringify({ appearance: { mode: "light", theme: "old" } }), { mode: "light" }],
    ];
    for (const [raw, expected] of cases) {
      await testEnv.DB.prepare("UPDATE users SET extra = ? WHERE id = ?")
        .bind(raw, user.userId)
        .run();
      const res = await trpcGet(web, "me.get", null, { cookie });
      expect(res.status).toBe(200);
      expect(await trpcBody(res)).toMatchObject({ appearance: expected });
    }
  });

  it("keeps appearance across sign-out and a fresh sign-in session", async () => {
    const email = "appearance-relogin@example.com";
    const password = "correct-horse-battery";
    const user = await signUpWeb(email, password);
    await patchWeb(cookieHeader(user.cookieJar), { appearance: { mode: "dark" } });

    const signOut = await web(
      "/v1/auth/sign-out",
      jsonRequest({}, { origin: APP_ORIGIN, cookie: cookieHeader(user.cookieJar) }),
    );
    expect(signOut.status).toBe(200);
    mergeCookies(user.cookieJar, signOut);

    const jar = new Map<string, string>();
    const signIn = await web(
      "/v1/auth/sign-in/email",
      jsonRequest({ email, password }, { origin: APP_ORIGIN, "cf-connecting-ip": uniqueIp() }),
    );
    expect(signIn.status).toBe(200);
    mergeCookies(jar, signIn);
    const me = await trpcGet(web, "me.get", null, { cookie: cookieHeader(jar) });
    expect(await trpcBody(me)).toMatchObject({ appearance: { mode: "dark" } });
  });

  it("reads and writes appearance on the bearer path and shared Me DTO endpoints", async () => {
    const user = await createBearerUser("appearance-bearer@example.com", "Bearer");
    const patched = await trpcPost(
      api,
      "me.patch",
      { appearance: { mode: "light" } },
      bearer(user.token),
    );
    expect(patched.status).toBe(200);
    expect(await trpcBody(patched)).toMatchObject({ appearance: { mode: "light" } });

    const me = await trpcGet(api, "me.get", null, bearer(user.token));
    expect(await trpcBody(me)).toMatchObject({ appearance: { mode: "light" } });

    const cleared = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(cleared.status).toBe(200);
    expect(await trpcBody(cleared)).toMatchObject({
      avatar_url: null,
      appearance: { mode: "light" },
    });
  });
});
