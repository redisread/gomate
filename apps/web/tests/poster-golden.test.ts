import { expect, test } from "nsh/test";
import type { ActivityDetail, LocationPublic } from "@gomate/app/core";
import { POSTER_COPY } from "@gomate/app/core";
import {
  buildActivityPoster,
  buildPlacePoster,
  bytesToBase64,
  encodeQrMatrix,
  layoutPoster,
  planQr,
  planQrMatrix,
  POSTER_LAYOUT,
  PosterLayoutError,
  type PosterFont,
  type PosterInfoPlacement,
  type PosterLayout,
  type PosterMeasurer,
  type PosterModel,
  type PosterOp,
  type PosterQrPlacement,
} from "@gomate/app/poster";
import fixturesJson from "./poster-golden.fixtures.json";

/**
 * Golden layout snapshots for the frozen share poster renderer (task #85).
 *
 * Deterministic text metrics keep these headless and dependency-free: each
 * snapshot records layout facts, the drawing ops outside the paper-texture
 * dots and QR module rects (kept as count + digest), plus full-op digests.
 * The fixtures live in `poster-golden.fixtures.json`; update policy is in
 * `docs/design/share-poster.md`.
 */

interface PosterGoldenSnapshot {
  facts: {
    titleLines: string[];
    titleBottom: number;
    infoRows: PosterInfoPlacement[][];
    descriptionLines: string[];
    descriptionBottom: number;
    urlLines: string[];
    urlFontSize: number | null;
    urlTop: number | null;
    urlBottom: number | null;
    qr: PosterQrPlacement;
    footerBottom: number;
  };
  ops: PosterOp[];
  paperDots: { count: number; digest: string };
  qrRects: { count: number; digest: string };
  opCount: number;
  opsDigest: string;
}

interface PosterGoldenError {
  code: string;
  message: string;
}

interface PosterGoldenBase64 {
  encodedLength: number;
  digest: string;
  head: string;
  tail: string;
  paddingAtEndOnly: boolean;
}

interface PosterGoldenFixtures {
  version: number;
  layouts: Record<string, PosterGoldenSnapshot>;
  errors: Record<string, PosterGoldenError>;
  base64: Record<string, PosterGoldenBase64>;
}

const golden = fixturesJson as unknown as PosterGoldenFixtures;

const PREVIEW_ORIGIN = "https://gomate-v2-web-preview.wujiahong2013.workers.dev";
const UUID = "5f0c1e9a-3b7d-4c2e-9a10-8d6f4b2c7e11";
const PREVIEW_ACTIVITY_URL = `${PREVIEW_ORIGIN}/activities/${UUID}`;
const PREVIEW_PLACE_URL = `${PREVIEW_ORIGIN}/places/${UUID}`;
const LONG_TITLE =
  "周末一起去南头古城散步看老房子喝咖啡逛小店拍照片聊聊天认识新朋友一起出发再绕去中山公园看日落";
const LONG_ADDRESS =
  "广东省深圳市南山区南头街道某条特别长的巷子里面一栋老房子的详细地址说明".repeat(2);
const LONG_LOCATION_NAME = "一个名字特别特别长的城市漫步地点用来测试高度截断与换行";

/** Approximates Chrome canvas metrics: CJK 1em, ASCII ~0.6em. */
function makeMeasurer(): PosterMeasurer {
  return {
    measureText(text: string, font: PosterFont): number {
      let width = 0;
      for (const ch of Array.from(text)) {
        const code = ch.charCodeAt(0);
        if (ch === " ") width += font.size * 0.28;
        else if (/[A-Za-z]/u.test(ch)) width += font.size * 0.62;
        else if (/[0-9]/u.test(ch)) width += font.size * 0.56;
        else if (code < 128) width += font.size * 0.45;
        else width += font.size;
      }
      return width;
    },
  };
}

function activity(overrides: Partial<ActivityDetail> = {}): ActivityDetail {
  return {
    id: UUID,
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区南头街道",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 5,
    going_count: 3,
    spots_left: 2,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "阿晴", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    viewer: null,
    ...overrides,
  };
}

function place(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id: UUID,
    region_id: "region-sz",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk", "food_and_drink"],
    tags: [],
    images: [],
    open_activity_count: 2,
    ...overrides,
  };
}

function fnv1a(text: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function digestText(text: string): string {
  return `${fnv1a(text, 0x811c9dc5)}${fnv1a(text, 0x9e3779b9)}`;
}

function isPaperDot(op: PosterOp): boolean {
  return (
    op.op === "rect" && op.w <= 2 && op.h <= 2 && (op.color === "#F2E8D4" || op.color === "#EEE2CA")
  );
}

function isQrModuleRect(op: PosterOp, qr: PosterQrPlacement): boolean {
  if (op.op !== "rect" || op.w !== qr.box || op.h !== qr.box) return false;
  const right = qr.darkX + qr.moduleCount * qr.box;
  const bottom = qr.darkY + qr.moduleCount * qr.box;
  return op.x >= qr.darkX && op.y >= qr.darkY && op.x + op.w <= right && op.y + op.h <= bottom;
}

function snapshotLayout(layout: PosterLayout): PosterGoldenSnapshot {
  const paperDots: PosterOp[] = [];
  const qrRects: PosterOp[] = [];
  const ops: PosterOp[] = [];
  for (const op of layout.ops) {
    if (isPaperDot(op)) paperDots.push(op);
    else if (isQrModuleRect(op, layout.qr)) qrRects.push(op);
    else ops.push(op);
  }
  return {
    facts: {
      titleLines: layout.titleLines,
      titleBottom: layout.titleBottom,
      infoRows: layout.infoRows,
      descriptionLines: layout.descriptionLines,
      descriptionBottom: layout.descriptionBottom,
      urlLines: layout.urlLines,
      urlFontSize: layout.urlFontSize,
      urlTop: layout.urlTop,
      urlBottom: layout.urlBottom,
      qr: layout.qr,
      footerBottom: layout.footerBottom,
    },
    ops,
    paperDots: { count: paperDots.length, digest: digestText(JSON.stringify(paperDots)) },
    qrRects: { count: qrRects.length, digest: digestText(JSON.stringify(qrRects)) },
    opCount: layout.ops.length,
    opsDigest: digestText(JSON.stringify(layout.ops)),
  };
}

function expectGolden(name: string, actual: unknown, expected: unknown): void {
  const actualText = JSON.stringify(actual, null, 2);
  const expectedText = JSON.stringify(expected, null, 2);
  if (actualText !== expectedText) {
    throw new Error(
      `poster golden "${name}" differs from poster-golden.fixtures.json.\n` +
        `Expected:\n${expectedText}\nActual:\n${actualText}`,
    );
  }
}

function expectSnapshot(name: string, layout: PosterLayout): PosterGoldenSnapshot {
  const snapshot = snapshotLayout(layout);
  expect(snapshot.paperDots.count).toBeGreaterThan(0);
  expect(snapshot.qrRects.count).toBeGreaterThan(0);
  expect(snapshot.opCount).toBeGreaterThan(snapshot.paperDots.count + snapshot.qrRects.count);
  expectGolden(name, snapshot, golden.layouts[name]);
  return snapshot;
}

function layoutOf(model: PosterModel): PosterLayout {
  return layoutPoster(model, makeMeasurer());
}

function infoTexts(layout: PosterLayout): string[] {
  return layout.infoRows.flat().map((item) => item.text);
}

function captureLayoutError(fn: () => unknown): PosterGoldenError {
  try {
    fn();
  } catch (error) {
    if (error instanceof PosterLayoutError) {
      return { code: error.code, message: posterErrorMessageFor(error.code) };
    }
    return { code: "unknown", message: String(error) };
  }
  return { code: "none", message: "" };
}

function posterErrorMessageFor(code: PosterLayoutError["code"]): string {
  switch (code) {
    case "qr_too_dense":
      return POSTER_COPY.qrTooDense;
    case "qr_too_long":
      return POSTER_COPY.qrTooLong;
    case "url_too_long":
      return POSTER_COPY.urlTooLong;
  }
}

// ---- Layout op snapshots ---------------------------------------------------

test("poster golden: activity long title wraps to two lines with ellipsis", () => {
  const model = buildActivityPoster(activity({ title: LONG_TITLE }), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),
    url: PREVIEW_ACTIVITY_URL,
  });
  const layout = layoutOf(model);
  expect(layout.titleLines.length).toBe(2);
  expect(layout.titleLines[1]!.endsWith("…")).toBe(true);
  expect(layout.titleBottom).toBe(
    POSTER_LAYOUT.title.y + 2 * POSTER_LAYOUT.title.activity.lineHeight,
  );
  expectSnapshot("activity-long-title", layout);
});

test("poster golden: activity long address truncates or drops the optional address pill", () => {
  const model = buildActivityPoster(
    activity({
      primary_location: {
        id: "loc-1",
        name: LONG_LOCATION_NAME,
        address: LONG_ADDRESS,
        cover_image: null,
      },
    }),
    {
      cityName: "深圳市",
      nowMs: Date.parse("2026-12-26T00:00:00.000Z"),

      url: PREVIEW_ACTIVITY_URL,
    },
  );
  const layout = layoutOf(model);
  expect(layout.infoRows.length).toBeLessThanOrEqual(2);
  const address = layout.infoRows
    .flat()
    .find((item) => item.kind === "pill" && item.text.startsWith("地址 · "));
  if (address !== undefined) expect(address.text.endsWith("…")).toBe(true);
  expectSnapshot("activity-long-address", layout);
});

test("poster golden: full-capacity activity shows the full spots pill", () => {
  const model = buildActivityPoster(
    activity({
      lifecycle: "pending_confirmation",
      capacity: 5,
      going_count: 5,
      spots_left: 0,
      recruitment_open: false,
    }),
    {
      cityName: "深圳市",
      nowMs: Date.parse("2026-12-26T00:00:00.000Z"),

      url: PREVIEW_ACTIVITY_URL,
    },
  );
  expect(model.info.some((item) => item.kind === "pill" && item.text === "已满员 · 5/5 人")).toBe(
    true,
  );
  const layout = layoutOf(model);
  expect(infoTexts(layout).includes("已满员 · 5/5 人")).toBe(true);
  expectSnapshot("activity-full-capacity", layout);
});

test("poster golden: activity with no intro skips the description block", () => {
  const model = buildActivityPoster(activity({ description: "" }), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),
    url: PREVIEW_ACTIVITY_URL,
  });
  const layout = layoutOf(model);
  expect(layout.descriptionLines).toEqual([]);
  expect(layout.descriptionBottom).toBe(POSTER_LAYOUT.description.y);
  expect(layout.qr.cardX).toBe(POSTER_LAYOUT.qrCard.x);
  expect(layout.qr.cardY).toBe(POSTER_LAYOUT.qrCard.y);
  expectSnapshot("activity-no-intro", layout);
});

test("poster golden: place long title and long address stay inside the layout", () => {
  const model = buildPlacePoster(place({ name: LONG_TITLE, address: LONG_ADDRESS }), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),
    url: PREVIEW_PLACE_URL,
  });
  const layout = layoutOf(model);
  expect(layout.titleLines.length).toBe(2);
  expect(layout.titleLines[1]!.endsWith("…")).toBe(true);
  expect(layout.titleBottom).toBe(POSTER_LAYOUT.title.y + 2 * POSTER_LAYOUT.title.place.lineHeight);
  const address = layout.infoRows
    .flat()
    .find((item) => item.kind === "pill" && item.text.startsWith("地址 · "));
  if (address !== undefined) expect(address.text.endsWith("…")).toBe(true);
  expectSnapshot("place-long-title-long-address", layout);
});

test("poster golden: place with no intro skips the description block", () => {
  const model = buildPlacePoster(place({ description: "" }), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),
    url: PREVIEW_PLACE_URL,
  });
  const layout = layoutOf(model);
  expect(layout.descriptionLines).toEqual([]);
  expect(layout.descriptionBottom).toBe(POSTER_LAYOUT.description.y);
  expectSnapshot("place-no-intro", layout);
});

test("poster golden: long URL with Q box < 5 downgrades to M box 5", () => {
  const url = `https://gomate.test/activities/${UUID}abcdefghijkl`;
  expect(url.length).toBe(79);
  const model = buildActivityPoster(activity(), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),
    url,
  });
  const layout = layoutOf(model);
  expect(layout.qr.level).toBe("M");
  expect(layout.qr.moduleCount).toBe(37);
  expect(layout.qr.box).toBe(5);
  expect(layout.qr.drawnSize).toBe(225);
  expect(layout.qr.offset).toBe(17);
  expectSnapshot("activity-qr-downgrade-q-to-m", layout);
});

// ---- QR failure paths ------------------------------------------------------

test("poster golden: QR box < 5 falls back from Q to M and errors when M is still < 5", () => {
  const downgradeUrl = `https://gomate.test/activities/${UUID}abcdefghijkl`;
  const q = encodeQrMatrix(downgradeUrl, "Q");
  expect(q !== null && q.size === 45).toBe(true);
  if (q !== null) expect(planQrMatrix(q, "Q")).toBeNull();
  const downgraded = planQr(downgradeUrl);
  expect(downgraded.ok).toBe(true);
  if (downgraded.ok) {
    expect(downgraded.plan.level).toBe("M");
    expect(downgraded.plan.matrix.size).toBe(37);
    expect(downgraded.plan.box).toBe(5);
    expect(downgraded.plan.offset).toBe(17);
  }

  const tooDenseUrl = `${PREVIEW_ORIGIN}/activities/${UUID}aaaa`;
  expect(tooDenseUrl.length).toBe(107);
  const m = encodeQrMatrix(tooDenseUrl, "M");
  expect(m !== null && m.size === 45).toBe(true);
  if (m !== null) expect(planQrMatrix(m, "M")).toBeNull();
  const dense = planQr(tooDenseUrl);
  expect(dense.ok).toBe(false);
  if (!dense.ok) expect(dense.reason).toBe("qr_too_dense");
  const denseModel = buildActivityPoster(activity(), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),

    url: tooDenseUrl,
  });
  const denseError = captureLayoutError(() => layoutOf(denseModel));
  expect(denseError.code).toBe("qr_too_dense");
  expectGolden("qr_too_dense", denseError, golden.errors.qr_too_dense);

  const tooLongUrl = `${PREVIEW_ORIGIN}/activities/${"x".repeat(2400)}`;
  const longModel = buildActivityPoster(activity(), {
    cityName: "深圳市",
    nowMs: Date.parse("2026-12-26T00:00:00.000Z"),

    url: tooLongUrl,
  });
  const longError = captureLayoutError(() => layoutOf(longModel));
  expect(longError.code).toBe("qr_too_long");
  expectGolden("qr_too_long", longError, golden.errors.qr_too_long);
});

// ---- #72 base64 chunking regression ---------------------------------------

/** Deterministic pseudo-random bytes (LCG), matching poster-base64.test.ts. */
function patternBytes(length: number, seed = 0x5f0c1e9a): Uint8Array {
  const bytes = new Uint8Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bytes[i] = (state >>> 16) & 0xff;
  }
  return bytes;
}

test("poster golden: bytesToBase64 across 32KB chunk boundaries matches golden digests (#72)", () => {
  for (const length of [32736, 32768, 32770, 400001]) {
    const out = bytesToBase64(patternBytes(length));
    const eq = out.indexOf("=");
    const snapshot: PosterGoldenBase64 = {
      encodedLength: out.length,
      digest: digestText(out),
      head: out.slice(0, 24),
      tail: out.slice(-24),
      paddingAtEndOnly: eq === -1 || eq >= out.length - 2,
    };
    expect(snapshot.paddingAtEndOnly).toBe(true);
    expectGolden(`base64/${length}`, snapshot, golden.base64[String(length)]);
  }
});
