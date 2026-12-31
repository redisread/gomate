/// <reference types="@cloudflare/vitest-plugin/types" />
import { beforeEach, describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  API_ORIGIN,
  api,
  bearer,
  cookieHeader,
  createBearerUser,
  jsonRequest,
  mergeCookies,
  randomToken,
  seedCatalog,
  sha256Base64Url,
  signUpWeb,
  testEnv,
  web,
  type BearerUser,
} from "./helpers";
import { readTrpc, trpcData, trpcGet, trpcPost } from "./trpc-test-helpers";

const MAX_BYTES = 2 * 1024 * 1024;

interface Problem {
  code: string;
  status: number;
  errors?: { path: string; code: string }[];
  request_id?: string;
}

interface MeBody {
  user_id: string;
  avatar_url: string | null;
  nickname: string | null;
}

async function trpcBody<T>(response: Response): Promise<T> {
  return trpcData<T>(await readTrpc(response));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function ascii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Minimal JPEG scan: SOI, optional APP1 EXIF, SOS header, scan bytes, EOI. */
function jpeg(options: { exif?: boolean; scan?: number[] } = {}): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  if (options.exif !== false) {
    const payload = concat([ascii("Exif\0\0"), ascii("GPS 22.5431N 114.0579E secret-camera")]);
    const length = payload.length + 2;
    parts.push(new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff]), payload);
  }
  parts.push(new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]));
  parts.push(new Uint8Array(options.scan ?? [0x12, 0x34, 0x56]));
  parts.push(new Uint8Array([0xff, 0xd9]));
  return concat(parts);
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(ascii(type), 4);
  out.set(data, 8);
  // CRC is not validated by the metadata stripper; keep the bytes zero.
  return out;
}

function png(options: { metadata?: boolean } = {}): Uint8Array {
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, 1);
  new DataView(header.buffer).setUint32(4, 1);
  header[8] = 8;
  header[9] = 6;
  const parts: Uint8Array[] = [PNG_SIGNATURE, pngChunk("IHDR", header)];
  if (options.metadata !== false) {
    parts.push(pngChunk("eXIf", concat([ascii("MM\0*"), ascii("secret-gps")])));
    parts.push(pngChunk("tEXt", ascii("Comment\0private note")));
  }
  parts.push(pngChunk("IDAT", new Uint8Array([0x78, 0x9c, 0x01])));
  parts.push(pngChunk("IEND", new Uint8Array(0)));
  return concat(parts);
}

function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const padded = data.length + (data.length % 2);
  const out = new Uint8Array(8 + padded);
  out.set(ascii(type), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

function webp(options: { metadata?: boolean } = {}): Uint8Array {
  const vp8x = new Uint8Array(10);
  vp8x[0] = options.metadata === false ? 0x10 : 0x1c; // EXIF(0x08) | XMP(0x04) when metadata is present
  const body = concat([
    webpChunk("VP8X", vp8x),
    webpChunk("VP8L", new Uint8Array([0x2f, 0x01, 0x02, 0x03, 0x04, 0x05])),
    ...(options.metadata === false
      ? []
      : [
          webpChunk("EXIF", concat([ascii("Exif\0\0"), ascii("secret-gps")])),
          webpChunk("XMP ", ascii("<x:xmpmeta>private note</x:xmpmeta>")),
        ]),
  ]);
  const header = new Uint8Array(12);
  header.set(ascii("RIFF"), 0);
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  header.set(ascii("WEBP"), 8);
  return concat([header, body]);
}

function uploadForm(
  bytes: Uint8Array | null,
  type = "image/jpeg",
  name = "avatar.jpg",
  extra: Record<string, string> = {},
): FormData {
  const form = new FormData();
  if (bytes !== null) form.append("file", new File([bytes], name, { type }));
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

function uploadApi(
  user: BearerUser,
  bytes: Uint8Array | null,
  type = "image/jpeg",
  name = "avatar.jpg",
): Promise<Response> {
  return api("/v1/me/avatar", {
    method: "POST",
    headers: bearer(user.token),
    body: uploadForm(bytes, type, name),
  });
}

function uploadWeb(
  jar: Map<string, string>,
  bytes: Uint8Array | null,
  type = "image/jpeg",
  name = "avatar.jpg",
): Promise<Response> {
  return web("/v1/me/avatar", {
    method: "POST",
    headers: { origin: APP_ORIGIN, cookie: cookieHeader(jar) },
    body: uploadForm(bytes, type, name),
  });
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

function expectProblem(body: Problem, code: string, status: number) {
  expect(body.code).toBe(code);
  expect(body.status).toBe(status);
}

async function fetchMedia(url: string): Promise<Response> {
  if (url.startsWith(API_ORIGIN)) return api(url.slice(API_ORIGIN.length));
  if (url.startsWith(APP_ORIGIN)) return web(url.slice(APP_ORIGIN.length));
  throw new Error(`unexpected media url ${url}`);
}

async function seedNativeOAuthClient(): Promise<void> {
  await testEnv.DB.prepare(
    `INSERT OR IGNORE INTO oauth_client
      (id, client_id, name, redirect_uris, client_credentials_scopes, disabled, scopes,
       application_type, token_endpoint_auth_method, grant_types, response_types, require_pkce)
     VALUES ('client-native', 'gomate-native', 'GoMate', ?, '[]', 0, ?, 'native', 'none', ?, ?, 1)`,
  )
    .bind(
      JSON.stringify(["gomate-auth://auth/callback"]),
      JSON.stringify(["profile", "email", "offline_access"]),
      JSON.stringify(["authorization_code", "refresh_token"]),
      JSON.stringify(["code"]),
    )
    .run();
}

/** Runs OAuth 2.1 authorize -> (consent) -> token for an existing Web session. */
async function oauthLogin(jar: Map<string, string>): Promise<string> {
  const verifier = randomToken(48);
  const challenge = await sha256Base64Url(verifier);
  const query = new URLSearchParams({
    response_type: "code",
    client_id: "gomate-native",
    redirect_uri: "gomate-auth://auth/callback",
    scope: "profile email offline_access",
    state: randomToken(12),
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const authorizeRes = await web(`/v1/auth/oauth2/authorize?${query}`, {
    headers: { cookie: cookieHeader(jar) },
  });
  mergeCookies(jar, authorizeRes);
  expect(authorizeRes.status).toBe(302);
  let callback = new URL(authorizeRes.headers.get("location") ?? "", APP_ORIGIN);
  if (callback.pathname === "/consent" || callback.pathname === "/v1/auth/oauth2/consent") {
    const consentRes = await web("/v1/auth/oauth2/consent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: APP_ORIGIN,
        cookie: cookieHeader(jar),
      },
      body: JSON.stringify({ accept: true, oauth_query: callback.search.slice(1) }),
    });
    const consentBody = (await consentRes.json()) as { redirect?: boolean; url?: string };
    expect(consentRes.status).toBe(200);
    expect(consentBody.redirect).toBe(true);
    callback = new URL(consentBody.url ?? "");
  }
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();
  const tokenRes = await web("/v1/auth/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code ?? "",
      redirect_uri: "gomate-auth://auth/callback",
      client_id: "gomate-native",
      code_verifier: verifier,
    }).toString(),
  });
  expect(tokenRes.status).toBe(200);
  return ((await tokenRes.json()) as { access_token: string }).access_token;
}

beforeEach(async () => {
  await clearMedia();
});

describe("POST/DELETE /v1/me/avatar and GET /v1/media/avatars/...", () => {
  it("uploads JPEG/PNG/WebP, stores stripped bytes under an immutable URL, and serves them publicly", async () => {
    const user = await createBearerUser("avatar-upload@example.com");
    const cases = [
      {
        type: "image/jpeg",
        name: "a.jpg",
        input: jpeg(),
        clean: jpeg({ exif: false }),
        ext: "jpg",
      },
      {
        type: "image/png",
        name: "a.png",
        input: png(),
        clean: png({ metadata: false }),
        ext: "png",
      },
      {
        type: "image/webp",
        name: "a.webp",
        input: webp(),
        clean: webp({ metadata: false }),
        ext: "webp",
      },
    ];
    for (const item of cases) {
      const res = await uploadApi(user, item.input, item.type, item.name);
      expect(res.status, item.type).toBe(200);
      expect(res.headers.get("cache-control"), item.type).toBe("no-store");
      const body = (await res.json()) as MeBody;
      expect(body.user_id).toBe(user.userId);
      const stored = await avatarPathFromDb(user.userId);
      expect(stored, item.type).toMatch(
        new RegExp(`^/v1/media/avatars/${user.userId}/[0-9a-f]{16}\\.${item.ext}$`),
      );
      expect(body.avatar_url, item.type).toBe(`${API_ORIGIN}${stored}`);

      // Stored bytes have metadata removed and are identical to the clean image.
      for (const base of [API_ORIGIN, APP_ORIGIN]) {
        const media = await fetchMedia(`${base}${stored}`);
        expect(media.status, `${base} ${item.type}`).toBe(200);
        expect(media.headers.get("content-type")).toBe(item.type);
        expect(media.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
        expect(media.headers.get("x-content-type-options")).toBe("nosniff");
        const bytes = new Uint8Array(await media.arrayBuffer());
        expect([...bytes], `${base} ${item.type}`).toEqual([...item.clean]);
      }
    }
  });

  it("maps the same bytes to the same immutable URL and deletes the replaced object", async () => {
    const user = await createBearerUser("avatar-replace@example.com");
    const first = (await (await uploadApi(user, jpeg({ scan: [1, 2, 3] }))).json()) as MeBody;
    const firstPath = await avatarPathFromDb(user.userId);
    expect(first.avatar_url).toBe(`${API_ORIGIN}${firstPath}`);

    // Same content again: same key, object still there.
    const repeat = (await (await uploadApi(user, jpeg({ scan: [1, 2, 3] }))).json()) as MeBody;
    expect(repeat.avatar_url).toBe(first.avatar_url);
    expect((await fetchMedia(first.avatar_url!)).status).toBe(200);

    // Different content: new key, old object removed from R2.
    const replaced = (await (await uploadApi(user, jpeg({ scan: [9, 9, 9] }))).json()) as MeBody;
    expect(replaced.avatar_url).not.toBe(first.avatar_url);
    expect(replaced.avatar_url!.startsWith(`${API_ORIGIN}/v1/media/avatars/${user.userId}/`)).toBe(
      true,
    );
    const oldMedia = await fetchMedia(first.avatar_url!);
    expect(oldMedia.status).toBe(404);
    expect(oldMedia.headers.get("cache-control")).toBe("no-store");
    expectProblem((await oldMedia.json()) as Problem, "not_found", 404);
    expect((await fetchMedia(replaced.avatar_url!)).status).toBe(200);
  });

  it("DELETE clears the avatar idempotently and removes the object", async () => {
    const user = await createBearerUser("avatar-delete@example.com");
    const uploaded = (await (await uploadApi(user, jpeg())).json()) as MeBody;
    const mediaUrl = uploaded.avatar_url!;

    const first = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(first.status).toBe(200);
    expect((await trpcBody<MeBody>(first)).avatar_url).toBeNull();
    expect(await avatarPathFromDb(user.userId)).toBeNull();
    expect((await fetchMedia(mediaUrl)).status).toBe(404);

    // Second delete is a no-op 200; Me now falls back to the default avatar.
    const second = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(second.status).toBe(200);
    expect((await trpcBody<MeBody>(second)).avatar_url).toBeNull();
    const me = await trpcBody<MeBody>(await trpcGet(api, "me.get", null, bearer(user.token)));
    expect(me.avatar_url).toBeNull();
  });

  it("keeps an external avatar_url untouched on Me and clears it on DELETE", async () => {
    const user = await createBearerUser("avatar-external@example.com");
    const external = "https://cdn.example.com/pictures/me.png";
    await testEnv.DB.prepare("UPDATE users SET image = ? WHERE id = ?")
      .bind(external, user.userId)
      .run();
    const me = await trpcBody<MeBody>(await trpcGet(api, "me.get", null, bearer(user.token)));
    expect(me.avatar_url).toBe(external);

    const del = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(del.status).toBe(200);
    expect((await trpcBody<MeBody>(del)).avatar_url).toBeNull();
  });

  it("rejects missing/unsupported/mismatched/malformed files with field errors", async () => {
    // A fresh user per case: every upload attempt counts toward the 10/hour throttle.
    const cases: Array<{
      label: string;
      error: string;
      request: (token: string) => Promise<Response>;
    }> = [];
    const add = (label: string, error: string, request: (token: string) => Promise<Response>) =>
      cases.push({ label, error, request });

    add("missing file", "required", (token) =>
      api("/v1/me/avatar", {
        method: "POST",
        headers: bearer(token),
        body: uploadForm(null, "image/jpeg", "x", { note: "hi" }),
      }),
    );
    add("string field", "required", (token) =>
      api("/v1/me/avatar", {
        method: "POST",
        headers: bearer(token),
        body: uploadForm(null, "image/jpeg", "x", { file: "not-a-file" }),
      }),
    );
    add("non-multipart body", "required", (token) =>
      api("/v1/me/avatar", jsonRequest({ file: "x" }, bearer(token))),
    );
    add("svg", "unsupported_type", (token) =>
      uploadApi(
        { token } as BearerUser,
        ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"),
        "image/svg+xml",
        "a.svg",
      ),
    );
    add("gif", "unsupported_type", (token) =>
      uploadApi({ token } as BearerUser, ascii("GIF89a...."), "image/gif", "a.gif"),
    );
    add("declared jpeg but png bytes", "invalid_image", (token) =>
      uploadApi({ token } as BearerUser, png(), "image/jpeg"),
    );
    add("text bytes declared as png", "invalid_image", (token) =>
      uploadApi({ token } as BearerUser, ascii("not an image"), "image/png", "a.png"),
    );
    add("truncated png", "invalid_image", (token) =>
      uploadApi({ token } as BearerUser, png().slice(0, 20), "image/png", "a.png"),
    );
    add("truncated webp", "invalid_image", (token) =>
      uploadApi({ token } as BearerUser, webp().slice(0, 20), "image/webp", "a.webp"),
    );
    add("truncated jpeg", "invalid_image", (token) =>
      uploadApi(
        { token } as BearerUser,
        new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]),
        "image/jpeg",
      ),
    );
    add("empty file", "invalid_image", (token) =>
      uploadApi({ token } as BearerUser, new Uint8Array(0), "image/jpeg"),
    );

    let caseIndex = 0;
    for (const item of cases) {
      caseIndex += 1;
      const user = await createBearerUser(`avatar-invalid-${caseIndex}@example.com`);
      const res = await item.request(user.token);
      expect(res.status, item.label).toBe(400);
      expect(res.headers.get("cache-control"), item.label).toBe("no-store");
      const body = (await res.json()) as Problem;
      expectProblem(body, "validation_failed", 400);
      expect(body.errors, item.label).toEqual([{ path: "body.file", code: item.error }]);
      expect(await avatarPathFromDb(user.userId), item.label).toBeNull();
    }
    expect((await testEnv.MEDIA!.list()).objects.length).toBe(0);
  });

  it("accepts exactly 2 MiB and rejects anything larger with 413 payload_too_large", async () => {
    const user = await createBearerUser("avatar-size@example.com");
    const base = jpeg();
    const exact = new Uint8Array(MAX_BYTES);
    exact.set(base.slice(0, base.length - 2), 0);
    exact.set([0xff, 0xd9], MAX_BYTES - 2);
    const ok = await uploadApi(user, exact);
    expect(ok.status).toBe(200);

    const tooBig = new Uint8Array(MAX_BYTES + 1);
    tooBig.set(exact);
    const res = await uploadApi(user, tooBig);
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expectProblem((await res.json()) as Problem, "payload_too_large", 413);
    // The oversized attempt did not replace the stored avatar.
    expect((await fetchMedia(((await ok.json()) as MeBody).avatar_url!)).status).toBe(200);
  });

  it("requires authentication and an active account", async () => {
    const unauth = await api("/v1/me/avatar", { method: "POST", body: uploadForm(jpeg()) });
    expect(unauth.status).toBe(401);
    expectProblem((await unauth.json()) as Problem, "unauthenticated", 401);
    const delUnauth = await trpcPost(api, "me.deleteAvatar", null);
    expect(delUnauth.status).toBe(401);

    const inactive = await createBearerUser("avatar-inactive@example.com");
    await testEnv.DB.prepare("UPDATE users SET status = 'suspended' WHERE id = ?")
      .bind(inactive.userId)
      .run();
    const blocked = await uploadApi(inactive, jpeg());
    expect(blocked.status).toBe(403);
    expectProblem((await blocked.json()) as Problem, "account_inactive", 403);
  });

  it("throttles uploads per user at 10/hour with Retry-After while deletes stay free", async () => {
    const user = await createBearerUser("avatar-throttle@example.com");
    for (let i = 0; i < 10; i += 1) {
      const res = await uploadApi(user, jpeg({ scan: [i + 1, 2, 3] }));
      expect(res.status, `upload ${i + 1}`).toBe(200);
    }
    const limited = await uploadApi(user, jpeg({ scan: [99] }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    const retryAfter = Number(limited.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expectProblem((await limited.json()) as Problem, "rate_limited", 429);

    const del = await trpcPost(api, "me.deleteAvatar", null, bearer(user.token));
    expect(del.status).toBe(200);

    // Another user is not affected by this user's bucket.
    const other = await createBearerUser("avatar-throttle-other@example.com");
    expect((await uploadApi(other, jpeg())).status).toBe(200);
  });

  it("validates media paths (400) and returns 404 no-store for missing objects", async () => {
    const user = await createBearerUser("avatar-paths@example.com");
    const invalid = [
      "/v1/media/avatars/not-a-user/0123456789abcdef.jpg",
      `/v1/media/avatars/${user.userId}/0123456789ABCDEF.jpg`,
      `/v1/media/avatars/${user.userId}/0123456789abcdef.gif`,
      `/v1/media/avatars/${user.userId}/0123456789abcde.jpg`,
      `/v1/media/avatars/${user.userId}/..%2Fsecret.jpg`,
    ];
    for (const path of invalid) {
      const res = await api(path);
      expect(res.status, path).toBe(400);
      expect(res.headers.get("cache-control"), path).toBe("no-store");
      expectProblem((await res.json()) as Problem, "validation_failed", 400);
    }
    // An extra path segment is an unknown route.
    const extra = await api(`/v1/media/avatars/${user.userId}/0123456789abcdef.jpg/extra`);
    expect(extra.status).toBe(404);
    expectProblem((await extra.json()) as Problem, "not_found", 404);
    const missing = await api(`/v1/media/avatars/${user.userId}/0123456789abcdef.jpg`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expectProblem((await missing.json()) as Problem, "not_found", 404);
  });

  it("expands uploaded avatar URLs in Me, activities, members, conversations, messages and blocks", async () => {
    const { cityId, locationId } = await seedCatalog();
    const host = await createBearerUser("avatar-host@example.com", "阿晴");
    const guest = await createBearerUser("avatar-guest@example.com", "小满");
    const hostUpload = await uploadApi(host, png(), "image/png", "a.png");
    expect(hostUpload.status).toBe(200);
    const hostMe = (await hostUpload.json()) as MeBody;
    const guestUpload = await uploadApi(guest, webp(), "image/webp", "a.webp");
    expect(guestUpload.status).toBe(200);
    const guestMe = (await guestUpload.json()) as MeBody;
    const hostStored = await avatarPathFromDb(host.userId);
    const guestStored = await avatarPathFromDb(guest.userId);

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
    expect(detail.host.avatar_url).toBe(`${API_ORIGIN}${hostStored}`);
    const groupId = detail.viewer.conversation_id!;

    const list = await trpcBody<{
      items: Array<{ id: string; host: { avatar_url: string | null } }>;
    }>(await trpcGet(api, "activities.list", { cityId }));
    expect(list.items.find((item) => item.id === detail.id)?.host.avatar_url).toBe(
      `${API_ORIGIN}${hostStored}`,
    );

    const joined = await trpcPost(
      api,
      "activities.join",
      { id: detail.id, planRevision: 1 },
      bearer(guest.token),
    );
    expect(joined.status).toBe(200);
    expect((await trpcBody<{ host: { avatar_url: string | null } }>(joined)).host.avatar_url).toBe(
      `${API_ORIGIN}${hostStored}`,
    );

    const members = await trpcBody<{
      items: Array<{ user_id: string; avatar_url: string | null }>;
    }>(await trpcGet(api, "activities.members", { id: detail.id }, bearer(guest.token)));
    expect(members.items.find((item) => item.user_id === host.userId)?.avatar_url).toBe(
      hostMe.avatar_url,
    );
    expect(members.items.find((item) => item.user_id === guest.userId)?.avatar_url).toBe(
      guestMe.avatar_url,
    );

    const myActivities = await trpcBody<{ items: Array<{ host: { avatar_url: string | null } }> }>(
      await trpcGet(
        api,
        "activities.myList",
        { role: "hosted", limit: 20, cursor: null },
        bearer(host.token),
      ),
    );
    expect(myActivities.items[0]?.host.avatar_url).toBe(`${API_ORIGIN}${hostStored}`);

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
    ).toBe(`${API_ORIGIN}${guestStored}`);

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
    expect(messages.items[0]?.sender?.avatar_url).toBe(`${API_ORIGIN}${guestStored}`);

    // ask-host opens a direct conversation; the host sees the guest as peer.
    const asked = await trpcPost(
      api,
      "conversations.askHost",
      { activityId: detail.id, opKey: crypto.randomUUID(), body: "你好" },
      bearer(guest.token),
    );
    expect(asked.status).toBe(200);
    const directId = (await trpcBody<{ conversation_id: string }>(asked)).conversation_id;
    const direct = await trpcBody<{
      peer: { avatar_url: string | null } | null;
    }>(await trpcGet(api, "conversations.get", { id: directId }, bearer(host.token)));
    expect(direct.peer?.avatar_url).toBe(`${API_ORIGIN}${guestStored}`);
    const conversations = await trpcBody<{
      items: Array<{ id: string; peer: { avatar_url: string | null } | null }>;
    }>(
      await trpcGet(
        api,
        "conversations.list",
        { limit: 20, cursor: null, updatedSince: null },
        bearer(host.token),
      ),
    );
    expect(conversations.items.find((item) => item.id === directId)?.peer?.avatar_url).toBe(
      `${API_ORIGIN}${guestStored}`,
    );

    const block = await trpcPost(api, "me.blockUser", { userId: guest.userId }, bearer(host.token));
    expect(block.status).toBe(200);
    const blocks = await trpcBody<{ items: Array<{ user_id: string; avatar_url: string | null }> }>(
      await trpcGet(api, "me.listBlocks", null, bearer(host.token)),
    );
    expect(blocks.items[0]?.avatar_url).toBe(`${API_ORIGIN}${guestStored}`);

    // Web entry expands the same stored paths against the app origin.
    const viaWeb = await trpcGet(web, "activities.get", { id: detail.id });
    expect((await trpcBody<{ host: { avatar_url: string | null } }>(viaWeb)).host.avatar_url).toBe(
      `${APP_ORIGIN}${hostStored}`,
    );
  });
});

describe("Web entry session and auth responses", () => {
  it("uploads with the cookie session and expands user.image in get-session and sign-in responses", async () => {
    const signed = await signUpWeb("avatar-web@example.com");
    const before = await web("/v1/auth/get-session", {
      headers: { cookie: cookieHeader(signed.cookieJar) },
    });
    const beforeBody = (await before.json()) as { user: { image: string | null } };
    expect(beforeBody.user.image).toBeNull();

    const res = await uploadWeb(signed.cookieJar, jpeg());
    expect(res.status).toBe(200);
    const me = (await res.json()) as MeBody;
    const stored = await avatarPathFromDb(signed.userId);
    expect(stored).toMatch(new RegExp(`^/v1/media/avatars/${signed.userId}/[0-9a-f]{16}\\.jpg$`));
    // Web responses carry the app origin, not the API origin.
    expect(me.avatar_url).toBe(`${APP_ORIGIN}${stored}`);

    const session = await web("/v1/auth/get-session", {
      headers: { cookie: cookieHeader(signed.cookieJar) },
    });
    const sessionBody = (await session.json()) as { user: { image: string | null } };
    expect(sessionBody.user.image).toBe(`${APP_ORIGIN}${stored}`);

    // Signing in again (new cookie session) keeps the custom avatar; neither
    // credential sign-in nor any Better Auth hook writes the provider picture
    // back over users.image (no social providers / updateUserInfoOnLink here).
    const signIn = await web(
      "/v1/auth/sign-in/email",
      jsonRequest(
        { email: signed.email, password: signed.password },
        { origin: APP_ORIGIN, "cf-connecting-ip": "198.51.100.77" },
      ),
    );
    expect(signIn.status).toBe(200);
    const signInBody = (await signIn.json()) as { user: { image: string | null } };
    expect(signInBody.user.image).toBe(`${APP_ORIGIN}${stored}`);
    expect(await avatarPathFromDb(signed.userId)).toBe(stored);

    const reloggedJar = new Map<string, string>();
    for (const line of signIn.headers.getSetCookie?.() ?? []) {
      const pair = line.split(";")[0] ?? "";
      const index = pair.indexOf("=");
      if (index > 0) reloggedJar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
    const meAfter = await trpcBody<MeBody>(
      await trpcGet(web, "me.get", null, { cookie: cookieHeader(reloggedJar) }),
    );
    expect(meAfter.avatar_url).toBe(`${APP_ORIGIN}${stored}`);

    // Deleting through the Web entry returns the default avatar and removes it.
    const del = await trpcPost(web, "me.deleteAvatar", null, {
      origin: APP_ORIGIN,
      cookie: cookieHeader(reloggedJar),
    });
    expect(del.status).toBe(200);
    expect((await trpcBody<MeBody>(del)).avatar_url).toBeNull();
    expect(await avatarPathFromDb(signed.userId)).toBeNull();
  });

  it("keeps the custom avatar across a later OAuth login, and the new token sees it expanded", async () => {
    await seedNativeOAuthClient();
    const signed = await signUpWeb("avatar-oauth@example.com");

    // First OAuth login, then the user sets a custom avatar through the API.
    const firstToken = await oauthLogin(signed.cookieJar);
    const upload = await uploadWeb(signed.cookieJar, jpeg());
    expect(upload.status).toBe(200);
    const stored = await avatarPathFromDb(signed.userId);
    expect(stored).toMatch(/^\/v1\/media\/avatars\//);
    const meAfterUpload = await trpcBody<MeBody>(
      await trpcGet(api, "me.get", null, bearer(firstToken)),
    );
    expect(meAfterUpload.avatar_url).toBe(`${API_ORIGIN}${stored}`);

    // A second OAuth login (authorize -> consent -> token) starts a new session
    // and must not write any provider picture over users.image.
    const secondToken = await oauthLogin(signed.cookieJar);
    expect(await avatarPathFromDb(signed.userId)).toBe(stored);
    const session = (await (
      await web("/v1/auth/get-session", { headers: { cookie: cookieHeader(signed.cookieJar) } })
    ).json()) as { user: { image: string | null } };
    expect(session.user.image).toBe(`${APP_ORIGIN}${stored}`);
    const meAfterSecondLogin = await trpcBody<MeBody>(
      await trpcGet(api, "me.get", null, bearer(secondToken)),
    );
    expect(meAfterSecondLogin.avatar_url).toBe(`${API_ORIGIN}${stored}`);
    expect((await fetchMedia(`${API_ORIGIN}${stored}`)).status).toBe(200);

    // The stored object is untouched by login: still the stripped JPEG.
    const bytes = new Uint8Array(await (await fetchMedia(`${API_ORIGIN}${stored}`)).arrayBuffer());
    expect([...bytes]).toEqual([...jpeg({ exif: false })]);

    // userinfo still requires the openid scope this server does not grant clients
    // (contract §8); picture expansion for OpenID-shaped payloads is covered by
    // expandMediaJson unit tests.
    const userinfo = await web("/v1/auth/oauth2/userinfo", {
      headers: { authorization: `Bearer ${secondToken}` },
    });
    expect(userinfo.status).toBe(400);
    expect(await userinfo.json()).toMatchObject({ error: "invalid_scope" });
  });
});
