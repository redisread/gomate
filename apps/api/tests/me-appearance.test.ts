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

const DEFAULT_APPEARANCE = {
  theme: "warm",
  mode: "system",
  festive_decorations: true,
};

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
  it("returns default appearance for a new user without writing users.extra", async () => {
    const user = await signUpWeb("appearance-default@example.com");
    const res = await trpcGet(web, "me.get", null, { cookie: cookieHeader(user.cookieJar) });
    expect(res.status).toBe(200);
    expect(await trpcBody(res)).toMatchObject({ appearance: DEFAULT_APPEARANCE });
    expect(await rawExtra(user.userId)).toBe("{}");
  });

  it("patches the whole appearance object and persists across GET", async () => {
    const user = await signUpWeb("appearance-patch@example.com");
    const cookie = cookieHeader(user.cookieJar);

    const first = await patchWeb(cookie, {
      appearance: { theme: "forest", mode: "dark", festive_decorations: false },
    });
    expect(first.status).toBe(200);
    const firstBody = await trpcBody<{ appearance: Record<string, unknown> }>(first);
    expect(firstBody.appearance).toEqual({
      theme: "forest",
      mode: "dark",
      festive_decorations: false,
    });

    const me = await trpcGet(web, "me.get", null, { cookie });
    expect(await trpcBody(me)).toMatchObject({
      appearance: { theme: "forest", mode: "dark", festive_decorations: false },
    });

    // Whole-object replacement: changing one field sends the full object.
    const second = await patchWeb(cookie, {
      appearance: { theme: "sea", mode: "light", festive_decorations: true },
    });
    expect(second.status).toBe(200);
    expect(await trpcBody(second)).toMatchObject({
      appearance: { theme: "sea", mode: "light", festive_decorations: true },
    });

    // A profile patch without appearance keeps the stored appearance.
    const profileOnly = await patchWeb(cookie, { nickname: "  小海  " });
    expect(profileOnly.status).toBe(200);
    expect(await trpcBody(profileOnly)).toMatchObject({
      nickname: "小海",
      appearance: { theme: "sea", mode: "light", festive_decorations: true },
    });

    // A combined patch updates both in one request.
    const combined = await patchWeb(cookie, {
      bio: "喜欢海边",
      appearance: { theme: "sakura", mode: "system", festive_decorations: false },
    });
    expect(combined.status).toBe(200);
    expect(await trpcBody(combined)).toMatchObject({
      nickname: "小海",
      bio: "喜欢海边",
      appearance: { theme: "sakura", mode: "system", festive_decorations: false },
    });
  });

  it.each([
    ["missing field", { appearance: { theme: "warm", mode: "system" } }],
    [
      "unknown key in appearance",
      {
        appearance: { theme: "warm", mode: "system", festive_decorations: true, extra: true },
      },
    ],
    ["invalid theme", { appearance: { theme: "neon", mode: "system", festive_decorations: true } }],
    ["invalid mode", { appearance: { theme: "warm", mode: "dim", festive_decorations: true } }],
    [
      "non-boolean festive_decorations",
      {
        appearance: { theme: "warm", mode: "system", festive_decorations: "yes" },
      },
    ],
    ["appearance string", { appearance: "warm" }],
    ["appearance null", { appearance: null }],
    ["appearance array", { appearance: [] }],
    [
      "unknown top-level field next to appearance",
      {
        nickname: "林默",
        appearance: { theme: "warm", mode: "system", festive_decorations: false },
        unknown: true,
      },
    ],
  ])("rejects %s with validation_failed and does not write", async (_label, body) => {
    badCase += 1;
    const user = await signUpWeb(`appearance-bad-${badCase}@example.com`);
    const cookie = cookieHeader(user.cookieJar);
    const res = await patchWeb(cookie, body as Record<string, unknown>);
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

    const patched = await patchWeb(cookie, {
      appearance: { theme: "warm", mode: "dark", festive_decorations: false },
    });
    expect(patched.status).toBe(200);
    const stored = JSON.parse((await rawExtra(user.userId)) ?? "{}") as Record<string, unknown>;
    expect(stored).toEqual({
      legacy_flag: true,
      nested: { k: 1 },
      appearance: { theme: "warm", mode: "dark", festive_decorations: false },
    });

    const profileOnly = await patchWeb(cookie, { nickname: "保留" });
    expect(profileOnly.status).toBe(200);
    const after = JSON.parse((await rawExtra(user.userId)) ?? "{}") as Record<string, unknown>;
    expect(after).toEqual(stored);
  });

  it("cleans dirty stored appearance field by field instead of failing", async () => {
    const user = await signUpWeb("appearance-dirty@example.com");
    const cookie = cookieHeader(user.cookieJar);

    const cases: Array<[string, Record<string, unknown>]> = [
      ["{}", {}],
      ['{"appearance":"oops"}', { theme: "warm", mode: "system", festive_decorations: true }],
      [
        JSON.stringify({
          appearance: { theme: "neon", mode: "dark", festive_decorations: false, extra: 1 },
        }),
        { theme: "warm", mode: "dark", festive_decorations: false },
      ],
      [
        JSON.stringify({ appearance: { theme: "sea", mode: null, festive_decorations: "no" } }),
        { theme: "sea", mode: "system", festive_decorations: true },
      ],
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
    const saved = await patchWeb(cookieHeader(user.cookieJar), {
      appearance: { theme: "forest", mode: "dark", festive_decorations: false },
    });
    expect(saved.status).toBe(200);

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
    expect(me.status).toBe(200);
    expect(await trpcBody(me)).toMatchObject({
      appearance: { theme: "forest", mode: "dark", festive_decorations: false },
    });
  });

  it("reads and writes appearance on the bearer path and in shared Me DTO endpoints", async () => {
    const user = await createBearerUser("appearance-bearer@example.com", "Bearer");
    const patched = await trpcPost(
      api,
      "me.patch",
      { appearance: { theme: "sakura", mode: "light", festive_decorations: false } },
      bearer(user.token),
    );
    expect(patched.status).toBe(200);
    expect(await trpcBody(patched)).toMatchObject({
      appearance: { theme: "sakura", mode: "light", festive_decorations: false },
    });

    const me = await trpcGet(api, "me.get", null, bearer(user.token));
    expect(await trpcBody(me)).toMatchObject({
      appearance: { theme: "sakura", mode: "light", festive_decorations: false },
    });

    // DELETE /v1/me/avatar shares meDto; it must carry the stored appearance too.
    const cleared = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(cleared.status).toBe(200);
    expect(await trpcBody(cleared)).toMatchObject({
      avatar_url: null,
      appearance: { theme: "sakura", mode: "light", festive_decorations: false },
    });
  });
});
