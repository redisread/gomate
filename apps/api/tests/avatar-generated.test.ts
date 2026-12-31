/// <reference types="@cloudflare/vitest-plugin/types" />
import { beforeEach, describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  API_ORIGIN,
  api,
  bearer,
  cookieHeader,
  createBearerUser,
  seedCatalog,
  signUpWeb,
  testEnv,
  web,
  type BearerUser,
} from "./helpers";
import { readTrpc, trpcData, trpcGet, trpcPost, trpcProblem } from "./trpc-test-helpers";

const SEED = "abcdefghij0123456789abcdefghij01";
const SEED_OTHER = "0123456789abcdef0123456789abcdef";
const SEED_UUID = "11111111-1111-4111-8111-111111111111";
const STORED_MEDIA = "/v1/media/avatars";

async function problemCode(response: Response): Promise<string> {
  const body = (await response.clone().json()) as unknown;
  if (Array.isArray(body))
    return String((body[0] as { error?: { data?: { code?: string } } })?.error?.data?.code ?? "");
  return String((body as { code?: string }).code ?? "");
}

interface Problem {
  code: string;
  status?: number;
  httpStatus?: number;
  errors?: { path: string; code: string }[];
}

interface MeBody {
  user_id: string;
  avatar_url: string | null;
  nickname: string | null;
}

function expectProblem(body: Problem, code: string, status: number): void {
  expect(body.code).toBe(code);
  expect(body.status ?? body.httpStatus).toBe(status);
}

function generated(user: BearerUser, seed: unknown): Promise<Response> {
  return trpcPost(api, "me.saveGeneratedAvatar", { seed }, bearer(user.token));
}

async function trpcBody<T>(response: Response): Promise<T> {
  return trpcData<T>(await readTrpc(response));
}

function generatedWeb(
  jar: Map<string, string>,
  seed: unknown,
  origin: string | null = APP_ORIGIN,
): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    cookie: cookieHeader(jar),
  };
  if (origin !== null) headers.origin = origin;
  return trpcPost(web, "me.saveGeneratedAvatar", { seed }, headers);
}

async function clearMedia(): Promise<void> {
  const bucket = testEnv.MEDIA;
  if (!bucket) return;
  const listed = await bucket.list();
  if (listed.objects.length > 0) {
    await bucket.delete(listed.objects.map((object) => object.key));
  }
}

async function avatarPathFromDb(userId: string): Promise<string | null> {
  const row = await testEnv.DB.prepare("SELECT image FROM users WHERE id = ?")
    .bind(userId)
    .first<{ image: string | null }>();
  return row?.image ?? null;
}

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

function uploadPhoto(user: BearerUser): Promise<Response> {
  const form = new FormData();
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x12, 0x34, 0x56, 0xff,
    0xd9,
  ]);
  form.append("file", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  return api("/v1/me/avatar", { method: "POST", headers: bearer(user.token), body: form });
}

beforeEach(async () => {
  await clearMedia();
});

describe("POST /v1/me/avatar/generated", () => {
  it("stores a generated seed, returns the expanded avatar URL, and serves the Doodles SVG", async () => {
    const user = await createBearerUser("avatar-generated@example.com", "阿晴");
    const res = await generated(user, SEED);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const me = await trpcBody<MeBody>(res);
    expect(me.user_id).toBe(user.userId);
    expect(me.avatar_url).toBe(`${API_ORIGIN}/v1/avatars/${SEED}.svg`);
    // D1 keeps the relative path; responses expand it.
    expect(await avatarPathFromDb(user.userId)).toBe(`/v1/avatars/${SEED}.svg`);

    const meRes = await trpcGet(api, "me.get", null, bearer(user.token));
    expect((await trpcBody<MeBody>(meRes)).avatar_url).toBe(`${API_ORIGIN}/v1/avatars/${SEED}.svg`);

    // The stored URL renders the same public Doodles SVG on both entries.
    const viaApi = await api(`/v1/avatars/${SEED}.svg`);
    const viaWeb = await web(`/v1/avatars/${SEED}.svg`);
    expect(viaApi.status).toBe(200);
    expect(viaWeb.status).toBe(200);
    expect(viaWeb.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(viaWeb.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const svg = await viaApi.text();
    expect(svg).toContain('data-wf-pack="doodles"');
    expect(await viaWeb.text()).toBe(svg);

    // Same seed is idempotent; a UUID seed is accepted as well.
    const repeat = await trpcBody<MeBody>(await generated(user, SEED));
    expect(repeat.avatar_url).toBe(me.avatar_url);
    const uuid = await generated(user, SEED_UUID);
    expect(uuid.status).toBe(200);
    expect((await trpcBody<MeBody>(uuid)).avatar_url).toBe(
      `${API_ORIGIN}/v1/avatars/${SEED_UUID}.svg`,
    );
    expect(await avatarPathFromDb(user.userId)).toBe(`/v1/avatars/${SEED_UUID}.svg`);

    // Unknown fields are rejected by the strict body schema.
    const extra = await trpcPost(
      api,
      "me.saveGeneratedAvatar",
      { seed: SEED, extra: true },
      bearer(user.token),
    );
    expect(extra.status).toBe(400);
    expectProblem(trpcProblem(await readTrpc(extra)) as Problem, "validation_failed", 400);
  });

  it("expands generated avatar paths in non-/v1/me DTOs (activity host, members, message sender)", async () => {
    const { cityId, locationId } = await seedCatalog();
    const host = await createBearerUser("avatar-generated-host@example.com", "阿晴");
    const guest = await createBearerUser("avatar-generated-guest@example.com", "小满");
    expect((await generated(host, SEED)).status).toBe(200);
    expect((await generated(guest, SEED_OTHER)).status).toBe(200);
    const hostUrl = `${API_ORIGIN}/v1/avatars/${SEED}.svg`;
    const guestUrl = `${API_ORIGIN}/v1/avatars/${SEED_OTHER}.svg`;

    const published = await trpcPost(
      api,
      "activities.publish",
      {
        requestKey: crypto.randomUUID(),
        title: "周末老城漫步",
        description: "从南头古城走到海边。",
        primaryLocationId: locationId,
        type: "citywalk",
        tagIds: [],
        startsAt: futureIso(48),
        endsAt: futureIso(51),
        capacity: 3,
        isMultiStop: false,
      },
      bearer(host.token),
    );
    expect(published.status).toBe(200);
    const detail = await trpcBody<{
      id: string;
      host: { avatar_url: string | null };
      viewer: { conversation_id: string | null };
    }>(published);
    expect(detail.host.avatar_url).toBe(hostUrl);
    const groupId = detail.viewer.conversation_id!;

    const list = await trpcBody<{
      items: Array<{ id: string; host: { avatar_url: string | null } }>;
    }>(await trpcGet(api, "activities.list", { cityId }));
    expect(list.items.find((item) => item.id === detail.id)?.host.avatar_url).toBe(hostUrl);

    const joined = await trpcPost(
      api,
      "activities.join",
      { id: detail.id, planRevision: 1 },
      bearer(guest.token),
    );
    expect(joined.status).toBe(200);

    const members = await trpcBody<{
      items: Array<{ user_id: string; avatar_url: string | null }>;
    }>(await trpcGet(api, "activities.members", { id: detail.id }, bearer(guest.token)));
    expect(members.items.find((item) => item.user_id === host.userId)?.avatar_url).toBe(hostUrl);
    expect(members.items.find((item) => item.user_id === guest.userId)?.avatar_url).toBe(guestUrl);

    const posted = await trpcPost(
      api,
      "conversations.sendMessage",
      {
        conversationId: groupId,
        opKey: crypto.randomUUID(),
        body: "到了吗",
        contextActivityId: null,
      },
      bearer(guest.token),
    );
    expect(posted.status).toBe(200);
    expect(
      (await trpcBody<{ message: { sender: { avatar_url: string | null } } }>(posted)).message
        .sender.avatar_url,
    ).toBe(guestUrl);

    const messages = await trpcBody<{
      items: Array<{ sender: { avatar_url: string | null } | null }>;
    }>(
      await trpcGet(
        api,
        "conversations.listMessages",
        { conversationId: groupId, limit: 30, before: null, after: null },
        bearer(host.token),
      ),
    );
    expect(messages.items[0]?.sender?.avatar_url).toBe(guestUrl);
  });

  it("works through the Web cookie entry with the origin check", async () => {
    const { userId, cookieJar } = await signUpWeb("avatar-generated-web@example.com");
    const res = await generatedWeb(cookieJar, SEED);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await trpcBody<MeBody>(res)).avatar_url).toBe(`${APP_ORIGIN}/v1/avatars/${SEED}.svg`);
    expect(await avatarPathFromDb(userId)).toBe(`/v1/avatars/${SEED}.svg`);

    const me = await trpcBody<MeBody>(
      await trpcGet(web, "me.get", null, { cookie: cookieHeader(cookieJar) }),
    );
    expect(me.avatar_url).toBe(`${APP_ORIGIN}/v1/avatars/${SEED}.svg`);
    // get-session's `user.image` goes through the same response-boundary expansion.
    const session = (await (
      await web("/v1/auth/get-session", { headers: { cookie: cookieHeader(cookieJar) } })
    ).json()) as { user?: { image?: string | null } };
    expect(session.user?.image).toBe(`${APP_ORIGIN}/v1/avatars/${SEED}.svg`);

    const noOrigin = await generatedWeb(cookieJar, SEED_OTHER, null);
    expect(noOrigin.status).toBe(403);
    expectProblem((await noOrigin.json()) as Problem, "origin_not_allowed", 403);
    const wrongOrigin = await generatedWeb(cookieJar, SEED_OTHER, "https://evil.example");
    expect(wrongOrigin.status).toBe(403);
    expect(await avatarPathFromDb(userId)).toBe(`/v1/avatars/${SEED}.svg`);
  });

  it("rejects invalid seeds and bodies with 400 validation_failed and leaves the avatar unchanged", async () => {
    const user = await createBearerUser("avatar-generated-invalid@example.com");
    expect((await generated(user, SEED)).status).toBe(200);
    const invalid: Array<{ label: string; seed: unknown }> = [
      { label: "empty", seed: "" },
      { label: "short", seed: "not-a-seed" },
      { label: "31 chars", seed: SEED.slice(0, 31) },
      { label: "33 chars", seed: `${SEED}x` },
      { label: "underscore", seed: `${SEED.slice(0, 31)}_` },
      { label: "slash", seed: `${SEED.slice(0, 31)}/` },
      { label: "dot svg", seed: `${SEED}.svg` },
      { label: "percent", seed: `${SEED.slice(0, 31)}%` },
      { label: "space", seed: `${SEED.slice(0, 31)} ` },
      { label: "number", seed: 42 },
      { label: "null", seed: null },
      { label: "missing", seed: undefined },
    ];
    for (const item of invalid) {
      const body: Record<string, unknown> = {};
      if (item.seed !== undefined) body.seed = item.seed;
      const res = await trpcPost(api, "me.saveGeneratedAvatar", body, bearer(user.token));
      expect(res.status, item.label).toBe(400);
      expect(res.headers.get("cache-control"), item.label).toBe("no-store");
      const problem = trpcProblem(await readTrpc(res)) as Problem;
      expectProblem(problem, "validation_failed", 400);
      expect(problem.errors?.[0]?.path, item.label).toBe("seed");
    }
    expect(await avatarPathFromDb(user.userId)).toBe(`/v1/avatars/${SEED}.svg`);
  });

  it("requires authentication and an active account", async () => {
    const unauth = await trpcPost(api, "me.saveGeneratedAvatar", { seed: SEED });
    expect(unauth.status).toBe(401);
    expect(await problemCode(unauth)).toBe("unauthenticated");

    const inactive = await createBearerUser("avatar-generated-inactive@example.com");
    expect((await generated(inactive, SEED_OTHER)).status).toBe(200);
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(inactive.userId)
      .run();
    const blocked = await generated(inactive, SEED);
    expect(blocked.status).toBe(403);
    expectProblem((await blocked.json()) as Problem, "account_inactive", 403);
    expect(await avatarPathFromDb(inactive.userId)).toBe(`/v1/avatars/${SEED_OTHER}.svg`);
  });

  it("throttles successful saves per user at 60/hour with Retry-After; invalid bodies and deletes do not count", async () => {
    const user = await createBearerUser("avatar-generated-throttle@example.com");
    // Invalid bodies fail validation before the bucket is touched.
    for (let i = 0; i < 5; i += 1) {
      const bad = await generated(user, "invalid");
      expect(bad.status).toBe(400);
    }
    for (let i = 0; i < 60; i += 1) {
      const res = await generated(user, String(i).padStart(32, "0"));
      expect(res.status, `generate ${i + 1}`).toBe(200);
    }
    const limited = await generated(user, String(60).padStart(32, "0"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    const retryAfter = Number(limited.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expectProblem(trpcProblem(await readTrpc(limited)) as Problem, "rate_limited", 429);

    // An invalid body is still a 400 (validation precedes the throttle check).
    expect((await generated(user, "invalid")).status).toBe(400);
    // The stored avatar was not replaced by a limited request.
    expect(await avatarPathFromDb(user.userId)).toBe(
      "/v1/avatars/00000000000000000000000000000059.svg",
    );

    // Deletes stay free, and the upload bucket is separate.
    expect((await trpcPost(api, "me.deleteAvatar", null, bearer(user.token))).status).toBe(200);
    expect((await uploadPhoto(user)).status).toBe(200);

    // Another user has an independent bucket.
    const other = await createBearerUser("avatar-generated-throttle-other@example.com");
    expect((await generated(other, SEED)).status).toBe(200);
  });

  it("removes a previous uploaded R2 object, ignores generated paths for deletion, and restores default", async () => {
    const user = await createBearerUser("avatar-generated-cleanup@example.com");
    const uploaded = await uploadPhoto(user);
    expect(uploaded.status).toBe(200);
    const uploadedMe = (await uploaded.json()) as MeBody;
    expect(await avatarPathFromDb(user.userId)).toContain(STORED_MEDIA);
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(1);

    const first = await generated(user, SEED);
    expect(first.status).toBe(200);
    expect(await avatarPathFromDb(user.userId)).toBe(`/v1/avatars/${SEED}.svg`);
    // The old uploaded object is gone and its URL now 404s.
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(0);
    const oldMediaPath = new URL(uploadedMe.avatar_url!).pathname;
    expect((await api(oldMediaPath)).status).toBe(404);

    // Replacing one generated avatar with another never touches R2.
    const second = await generated(user, SEED_OTHER);
    expect(second.status).toBe(200);
    expect(await avatarPathFromDb(user.userId)).toBe(`/v1/avatars/${SEED_OTHER}.svg`);
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(0);

    // Restoring the default clears the generated path.
    const del = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(del.status).toBe(200);
    expect((await trpcBody<MeBody>(del)).avatar_url).toBeNull();
    expect(await avatarPathFromDb(user.userId)).toBeNull();
    // DELETE is idempotent when already default.
    expect((await trpcPost(api, "me.deleteAvatar", null, bearer(user.token))).status).toBe(200);

    // Uploading a photo over a generated avatar stores R2 media normally.
    expect((await generated(user, SEED)).status).toBe(200);
    const again = await uploadPhoto(user);
    expect(again.status).toBe(200);
    expect(await avatarPathFromDb(user.userId)).toContain(STORED_MEDIA);
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(1);
    // And a generated avatar after that deletes the uploaded object again.
    expect((await generated(user, SEED_UUID)).status).toBe(200);
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(0);
  });
});
