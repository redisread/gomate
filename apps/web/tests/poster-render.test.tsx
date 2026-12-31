import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import { POSTER_COPY } from "@gomate/app/core";

/**
 * Real OffscreenCanvas poster rendering (task #63). On `nsh test --target web`
 * (headless Chrome) `renderPoster` encodes 1080×1440 PNGs and the test saves
 * them to `apps/web/.nsh/web-screenshots/`; on the headless engine the same
 * entry runs up to `convertToBlob`, which rejects there (`encode_failed`).
 */

const PREVIEW_ORIGIN = "https://gomate-v2-web-preview.wujiahong2013.workers.dev";
const UUID = "5f0c1e9a-3b7d-4c2e-9a10-8d6f4b2c7e11";
const ACTIVITY_URL = `${PREVIEW_ORIGIN}/activities/${UUID}`;
const PLACE_URL = `${PREVIEW_ORIGIN}/places/${UUID}`;
const SHOT_DIR = ".nsh/web-screenshots";

type App = Awaited<ReturnType<typeof open>>;

function launch(params: Record<string, unknown>): Promise<App> {
  return open("./poster-test-entry.tsx", {
    platform: "web",
    width: 1080,
    height: 1440,
    host: { params },
  });
}

function textWith(app: App, prefix: string): string | null {
  const found = app.texts().find((text) => text.startsWith(prefix));
  return found ?? null;
}

async function settle(app: App): Promise<"ready" | "error"> {
  await app.waitUntil(
    () => {
      const texts = app.texts();
      return texts.includes("state:ready") || texts.includes("state:error");
    },
    { timeout: 20000 },
  );
  return app.texts().includes("state:ready") ? "ready" : "error";
}

function isPng(bytes: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

/** Shared assertions for a successful real-browser render. */
async function expectRendered(app: App, shotName: string, expectedUrl: string): Promise<void> {
  expect(textWith(app, "sig:")).toBe("sig:89504e470d0a1a0a");
  expect(textWith(app, "size:")).toBe("size:1080x1440");
  expect(textWith(app, "det:")).toBe("det:true");
  expect(textWith(app, "url:")).toBe(`url:${expectedUrl}`);
  // Real preview URL (91–103 bytes) → M v6: 41 modules, box 5, 245px drawn,
  // integer offset 7 → block origin (99, 1027).
  expect(textWith(app, "qr:")).toBe("qr:M:41:5:245:7:99:1027");
  const bytesText = textWith(app, "bytes:");
  expect(bytesText !== null).toBe(true);
  const byteLength = Number((bytesText ?? "bytes:0").slice("bytes:".length));
  expect(byteLength).toBeGreaterThan(100000);
  expect(byteLength).toBeLessThan(2000000);
  const dataLenText = textWith(app, "datalen:");
  const dataUrlLength = Number((dataLenText ?? "datalen:0").slice("datalen:".length));
  expect(dataUrlLength).toBeGreaterThan(byteLength);
  // The 400–450KB PNG encodes to > 500KB of base64: the artifact data URL must
  // match a whole-buffer `btoa` reference, strict-decode back to the exact
  // bytes, and carry padding only at the end (#66).
  expect(textWith(app, "dref:")).toBe("dref:true");
  expect(textWith(app, "dstrict:")).toBe("dstrict:true");
  expect(textWith(app, "dpad:")).toBe("dpad:true");

  const titleText = textWith(app, "title:") ?? "";
  const titleLines = titleText.slice("title:".length).split("|");
  expect(titleLines.length).toBeGreaterThan(0);
  expect(titleLines.length).toBeLessThanOrEqual(2);

  const urlText = textWith(app, "urltext:") ?? "";
  const urlLines = urlText.slice("urltext:".length).split("|");
  expect(urlLines.length).toBeGreaterThan(0);
  expect(urlLines.length).toBeLessThanOrEqual(3);
  // Readable URL matches the QR payload character for character.
  expect(urlLines.join("")).toBe(expectedUrl);

  await app.wait(600);
  expect(app.shows("id:poster-sheet")).toBe(true);
  const shot = await app.screenshot(`${SHOT_DIR}/${shotName}`);
  expect(isPng(shot)).toBe(true);
  expect(shot.length).toBeGreaterThan(10000);
}

test("poster-dialog: preview prefers a Blob URL and falls back to the data URL (#64)", async () => {
  const app = await launch({ probe: "preview" });
  await app.waitUntil(() => app.texts().some((text) => text.includes('"hasURL":')), {
    timeout: 5000,
  });
  const raw = app.texts().find((text) => text.startsWith('{"hasURL":')) ?? "{}";
  const parsed = JSON.parse(raw) as {
    hasCreate?: boolean;
    ok?: {
      assigned?: boolean;
      startsBlob?: boolean;
      cached?: boolean;
      createCalls?: number;
      lastType?: string;
      lastSize?: number;
      revoked?: string[];
    };
    fallback?: { assigned?: boolean; equalsDataUrl?: boolean; revokeCalls?: number };
    real?: { assigned?: boolean; isBlob?: boolean; revokeMatches?: boolean; skipped?: boolean };
  };
  expect(parsed.ok?.assigned).toBe(true);
  expect(parsed.ok?.startsBlob).toBe(true);
  expect(parsed.ok?.cached).toBe(true);
  expect(parsed.ok?.createCalls).toBe(1);
  expect(parsed.ok?.lastType).toBe("image/png");
  expect(parsed.ok?.lastSize).toBe(4);
  expect(parsed.ok?.revoked).toEqual(["blob:gomate-preview-probe"]);
  expect(parsed.fallback?.assigned).toBe(true);
  expect(parsed.fallback?.equalsDataUrl).toBe(true);
  expect(parsed.fallback?.revokeCalls).toBe(0);
  if (parsed.hasCreate === true) {
    expect(parsed.real?.assigned).toBe(true);
    expect(parsed.real?.isBlob).toBe(true);
    expect(parsed.real?.revokeMatches).toBe(true);
  }
});

test("poster-render: activity poster PNG via real OffscreenCanvas (web) / encode_failed headless", async () => {
  const app = await launch({ kind: "activity" });
  const state = await settle(app);
  if (state === "error") {
    // Headless engine has OffscreenCanvas but no encoder: fails clearly, never throws.
    expect(textWith(app, "code:")).toBe("code:encode_failed");
    expect(textWith(app, "message:")).toBe(`message:${POSTER_COPY.renderFailed}`);
    return;
  }
  await expectRendered(app, "poster-activity.png", ACTIVITY_URL);
  const titleLines = (textWith(app, "title:") ?? "").slice("title:".length).split("|");
  expect(titleLines.length).toBe(2); // 17-char title wraps to two lines without truncation
});

test("poster-render: place poster PNG via real OffscreenCanvas (web) / encode_failed headless", async () => {
  const app = await launch({ kind: "place" });
  const state = await settle(app);
  if (state === "error") {
    expect(textWith(app, "code:")).toBe("code:encode_failed");
    return;
  }
  await expectRendered(app, "poster-place.png", PLACE_URL);
  const titleLines = (textWith(app, "title:") ?? "").slice("title:".length).split("|");
  expect(titleLines).toEqual(["南头古城"]);
});

test("poster-render: long-copy activity poster renders with truncation and stays within the poster", async () => {
  const app = await launch({ kind: "activity", variant: "long" });
  const state = await settle(app);
  if (state === "error") {
    expect(textWith(app, "code:")).toBe("code:encode_failed");
    return;
  }
  await expectRendered(app, "poster-long-copy.png", ACTIVITY_URL);
  const title = (textWith(app, "title:") ?? "").slice("title:".length);
  expect(title.split("|").length).toBe(2);
  expect(title.endsWith("…")).toBe(true);
});

test("poster-render: an over-capacity URL fails with qr_too_dense before any encoding", async () => {
  const app = await launch({ kind: "activity", variant: "toolong" });
  const state = await settle(app);
  expect(state).toBe("error");
  expect(textWith(app, "code:")).toBe("code:qr_too_dense");
  expect(textWith(app, "message:")).toBe(`message:${POSTER_COPY.qrTooDense}`);
  expect(app.shows("id:poster-sheet")).toBe(false);
});
