/**
 * Share poster layout (task #63, "号外头版"): pure text measurement, wrapping
 * and display-list layout.
 *
 * - `layoutPoster(model, measurer)` is pure: it turns the poster model into a
 *   display list (`PosterLayout.ops`) plus layout facts for assertions. Text
 *   wrapping is always measured at runtime (`measureText`), never counted in
 *   characters.
 * - Canvas drawing and PNG encoding live in `poster-canvas.ts`.
 * - Everything uses the fixed warm "周末号外" palette (static values,
 *   independent of the user's runtime theme or the runtime appearance customization).
 *
 * Frozen surface (task #85, `docs/design/share-poster.md`): the share poster
 * keeps the fixed warm "号外头版" brand style — never read the runtime theme,
 * dark mode or runtime appearance customization here, and do not add platform or theme
 * branches to layout/drawing. New platforms belong in the `poster-export-*.ts`
 * adapters; any new visual requirement needs review before changing this file.
 * Golden layout-op snapshots in `apps/web/tests/poster-golden.test.ts` guard it.
 */

import { GUEST_COLORS } from "../guest-home/guest-home";
import type { PosterInfoItem, PosterModel, PosterPillTone } from "./poster";
import { QR_CARD, planQr, type QrLevel, type QrRenderPlan } from "./qr";

export interface PosterFont {
  size: number;
  weight: number;
}

export interface PosterGradient {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stops: readonly (readonly [number, string])[];
}

export type PosterFill = string | PosterGradient;

export interface PosterMeasurer {
  measureText(text: string, font: PosterFont): number;
}

export type PosterOp =
  | { op: "rect"; x: number; y: number; w: number; h: number; color: string }
  | {
      op: "roundRect";
      x: number;
      y: number;
      w: number;
      h: number;
      radius: number;
      fill: PosterFill;
    }
  | {
      op: "roundRectStroke";
      x: number;
      y: number;
      w: number;
      h: number;
      radius: number;
      color: string;
      lineWidth: number;
    }
  | { op: "circle"; cx: number; cy: number; radius: number; color: string; alpha: number }
  | {
      op: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      width: number;
      alpha: number;
    }
  | {
      op: "text";
      text: string;
      x: number;
      top: number;
      font: PosterFont;
      color: string;
      alpha: number;
    };

export interface PosterInfoPlacement {
  kind: "pill" | "host";
  tone: PosterPillTone | null;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
}

export interface PosterQrPlacement {
  cardX: number;
  cardY: number;
  cardSize: number;
  cardRadius: number;
  level: QrLevel;
  moduleCount: number;
  box: number;
  quiet: number;
  drawnSize: number;
  offset: number;
  /** Top-left pixel of the first module after the quiet zone. */
  darkX: number;
  darkY: number;
}

export interface PosterLayout {
  model: PosterModel;
  ops: PosterOp[];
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
}

export type PosterLayoutErrorCode = "qr_too_long" | "qr_too_dense" | "url_too_long";

export class PosterLayoutError extends Error {
  readonly code: PosterLayoutErrorCode;

  constructor(code: PosterLayoutErrorCode) {
    super(code);
    this.name = "PosterLayoutError";
    this.code = code;
  }
}

const C = GUEST_COLORS;

/** Fixed "号外头版" layout constants (1080×1440 coordinate space). */
export const POSTER_LAYOUT = {
  width: 1080,
  height: 1440,
  margin: 72,
  contentWidth: 936,
  safeTop: 180,
  safeBottom: 1260,
  header: {
    markSize: 52,
    markCenterX: 98,
    markCenterY: 220,
    brandX: 140,
    brand: "GoMate",
    brandSize: 44,
    brandWeight: 800,
    brandLineHeight: 56,
    brandLineTop: 192,
    badgeSize: 28,
    badgeWeight: 800,
    badgePadX: 26,
    badgeHeight: 54,
    rule1Y: 266,
    rule1H: 4,
    rule2Y: 275,
    rule2H: 2,
  },
  cover: {
    x: 72,
    y: 298,
    w: 936,
    h: 256,
    radius: 28,
    typePillInset: 28,
    typePillHeight: 54,
    typePillPadX: 22,
    typePillFont: { size: 29, weight: 700 },
    monogramSize: 200,
    monogramWeight: 800,
    monogramRight: 44,
    monogramTop: 342,
    monogramAlpha: 0.18,
    decorDot: { offsetRight: 150, offsetTop: 100, radius: 96, alpha: 0.5 },
    decorGlow: { offsetLeft: 120, offsetBottom: 80, radius: 70, alpha: 0.38 },
  },
  title: {
    x: 72,
    y: 578,
    width: 936,
    maxLines: 2,
    weight: 800,
    activity: { size: 74, lineHeight: 86 },
    place: { size: 84, lineHeight: 88 },
  },
  info: {
    x: 72,
    y: 768,
    width: 936,
    rowHeight: 55,
    rowGap: 8,
    itemGap: 12,
    pillPadX: 22,
    pillFont: { size: 29, weight: 700 },
    hostFont: { size: 29, weight: 400 },
    minOptionalWidth: 180,
    minHostWidth: 240,
  },
  description: {
    x: 72,
    y: 904,
    width: 936,
    size: 29,
    weight: 400,
    lineHeight: 41,
    maxLines: 2,
  },
  qrCard: {
    x: QR_CARD.x,
    y: QR_CARD.y,
    size: QR_CARD.size,
    radius: QR_CARD.radius,
    strokeWidth: 2,
  },
  right: {
    x: 340,
    width: 668,
    hintY: 1000,
    hintSize: 44,
    hintWeight: 800,
    hintLineHeight: 56,
    urlWeight: 600,
    urlMaxLines: 3,
    urlMinTop: 1064,
    urlBottom: 1188,
    urlFonts: [
      { size: 28, lineHeight: 34 },
      { size: 26, lineHeight: 32 },
      { size: 24, lineHeight: 30 },
      { size: 22, lineHeight: 28 },
    ],
    signSize: 26,
    signWeight: 500,
    signLineHeight: 32,
    signLineTops: [1196, 1228],
  },
  footer: {
    y: 1318,
    lineHeight: 38,
    leftX: 72,
    rightX: 1008,
    leftSize: 28,
    leftWeight: 600,
    rightSize: 24,
    rightWeight: 500,
    lineGap: 20,
    minLineWidth: 24,
  },
} as const;

const NO_LINE_START = new Set(Array.from("，。、；：！？）》」』】…·"));
const TRIM_BEFORE_ELLIPSIS = new Set(Array.from("，。、；：！？）》」』】…·,.;:!? "));

/** Collapses whitespace runs (incl. newlines) into single spaces and trims. */
export function normalizeCopy(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

interface WrapToken {
  text: string;
  word: boolean;
  space: boolean;
}

function tokenize(text: string): WrapToken[] {
  const tokens: WrapToken[] = [];
  let word = "";
  const flush = () => {
    if (word.length > 0) {
      tokens.push({ text: word, word: true, space: false });
      word = "";
    }
  };
  for (const ch of Array.from(text)) {
    if (/[A-Za-z0-9]/u.test(ch)) {
      word += ch;
      continue;
    }
    flush();
    if (ch === " ") {
      if (tokens.length > 0 && tokens[tokens.length - 1]!.space !== true) {
        tokens.push({ text: " ", word: false, space: true });
      }
    } else {
      tokens.push({ text: ch, word: false, space: false });
    }
  }
  flush();
  return tokens;
}

/** Truncates `text` to a single line `≤ maxWidth`, ending in 「…」 when cut. */
export function truncateToWidth(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  const normalized = normalizeCopy(text);
  if (normalized.length === 0) return "";
  if (measure(normalized) <= maxWidth) return normalized;
  return cutWithEllipsis(normalized, maxWidth, measure);
}

function cutWithEllipsis(
  normalized: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  const ellipsis = "…";
  const chars = Array.from(normalized);
  while (chars.length > 0 && TRIM_BEFORE_ELLIPSIS.has(chars[chars.length - 1]!)) chars.pop();
  while (chars.length > 0 && measure(chars.join("") + ellipsis) > maxWidth) {
    chars.pop();
    while (chars.length > 0 && TRIM_BEFORE_ELLIPSIS.has(chars[chars.length - 1]!)) chars.pop();
  }
  const head = chars.join("");
  if (head.length === 0) return measure(ellipsis) <= maxWidth ? ellipsis : "";
  return head + ellipsis;
}

/**
 * Wraps `text` into at most `maxLines` lines at `maxWidth` px:
 * - greedy by measured width; ASCII runs stay together when they fit a line;
 * - no line starts with closing punctuation (kinsoku): when punctuation would
 *   start a line, the previous line's last character moves down with it;
 * - when more lines remain, the last kept line is truncated with 「…」.
 */
export function wrapLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: (text: string) => number,
): string[] {
  const normalized = normalizeCopy(text);
  if (normalized.length === 0 || maxLines <= 0) return [];
  const tokens = tokenize(normalized);
  const lines: string[] = [];
  let line = "";
  const pushLine = () => {
    lines.push(line.trimEnd());
    line = "";
  };
  const appendBroken = (word: string) => {
    const rest = Array.from(word);
    let index = 0;
    while (index < rest.length) {
      let take = 0;
      for (let count = 1; count <= rest.length - index; count += 1) {
        const candidate = line + rest.slice(index, index + count).join("");
        if (measure(candidate) <= maxWidth) take = count;
        else break;
      }
      if (take === 0) {
        if (line.length > 0) {
          pushLine();
          continue;
        }
        take = 1;
      }
      line += rest.slice(index, index + take).join("");
      index += take;
      if (index < rest.length) pushLine();
    }
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (token.space) {
      if (line.length === 0) continue;
      const next = tokens[i + 1];
      if (next === undefined) continue;
      if (measure(line + " " + next.text) <= maxWidth) line += " ";
      else pushLine();
      continue;
    }
    const candidate = line + token.text;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line.length === 0) {
      if (token.word) appendBroken(token.text);
      else line = token.text;
      continue;
    }
    if (!token.word && NO_LINE_START.has(token.text)) {
      const chars = Array.from(line);
      if (chars.length >= 2) {
        const carry = chars.pop()!;
        line = chars.join("").trimEnd();
        pushLine();
        line = carry + token.text;
      } else {
        // A single-character line cannot give up a character: keep the
        // punctuation with it rather than starting the next line with it.
        line = candidate;
      }
      continue;
    }
    pushLine();
    if (token.word) {
      if (measure(token.text) <= maxWidth) line = token.text;
      else appendBroken(token.text);
    } else {
      line = token.text;
    }
  }
  if (line.length > 0) lines.push(line.trimEnd());
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1]!;
  let base = last;
  while (base.length > 0 && TRIM_BEFORE_ELLIPSIS.has(base[base.length - 1]!)) {
    base = base.slice(0, -1);
  }
  // Always mark truncation, even when the last kept line happens to fill the width.
  kept[maxLines - 1] =
    base.length > 0 && measure(base + "…") <= maxWidth
      ? base + "…"
      : cutWithEllipsis(base, maxWidth, measure);
  return kept;
}

/**
 * Breaks a URL at any character to `maxWidth` px (no ellipsis, never alters
 * the text). Returns null when it needs more than `maxLines` lines.
 */
export function wrapUrlLines(
  url: string,
  maxWidth: number,
  maxLines: number,
  measure: (text: string) => number,
): string[] | null {
  const chars = Array.from(url);
  const lines: string[] = [];
  let line = "";
  for (const ch of chars) {
    if (line.length > 0 && measure(line + ch) > maxWidth) {
      lines.push(line);
      if (lines.length >= maxLines) return null;
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line.length > 0) lines.push(line);
  if (lines.length > maxLines) return null;
  for (const item of lines) {
    if (measure(item) > maxWidth) return null;
  }
  return lines;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lineTextTop(lineTop: number, lineHeight: number, size: number): number {
  return Math.round(lineTop + (lineHeight - size) / 2);
}

function roundedStroke(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
} {
  const inset = 1;
  return {
    x: x + inset,
    y: y + inset,
    w: w - inset * 2,
    h: h - inset * 2,
    r: Math.max(0, r - inset),
  };
}

interface FlowItem {
  item: PosterInfoItem;
  text: string;
  w: number;
}

interface InfoFlow {
  rows: FlowItem[][];
  ops: PosterOp[];
  placements: PosterInfoPlacement[][];
}

/**
 * Flows the info items (time → spots → location → host → optional address)
 * into at most two rows: max two pills per row, 55px pill height, 12px gaps.
 * Optional items (address) are truncated / dropped first when room runs out;
 * the host line is kept and truncates the preceding pill before itself.
 */
function layoutInfo(items: readonly PosterInfoItem[], measure: PosterMeasurer): InfoFlow {
  const L = POSTER_LAYOUT.info;
  const measurePill = (text: string) => measure.measureText(text, L.pillFont);
  const measureHost = (text: string) => measure.measureText(text, L.hostFont);
  const maxPillText = L.width - L.pillPadX * 2;
  const pillWidth = (text: string) => Math.round(measurePill(text) + L.pillPadX * 2);
  const hostWidth = (text: string) => Math.round(measureHost(text));
  const rowTops = [L.y, L.y + L.rowHeight + L.rowGap];
  const maxRows = 2;

  const flowItems: FlowItem[] = items.map((item) => {
    if (item.kind === "pill") {
      const text = truncateToWidth(item.text, maxPillText, measurePill);
      return { item, text, w: pillWidth(text) };
    }
    const text = truncateToWidth(item.text, L.width, measureHost);
    return { item, text, w: hostWidth(text) };
  });

  const rows: FlowItem[][] = [];
  const rowUsed: number[] = [];
  const rowPills: number[] = [];

  const currentRow = () => rows.length - 1;
  const gapBefore = (r: number) => (rows[r]!.length > 0 ? L.itemGap : 0);
  const fits = (r: number, f: FlowItem) => rowUsed[r]! + gapBefore(r) + f.w <= L.width;
  const pillsIn = (r: number) => rowPills[r]!;
  const addToRow = (r: number, f: FlowItem) => {
    rowUsed[r] = rowUsed[r]! + gapBefore(r) + f.w;
    rows[r]!.push(f);
    if (f.item.kind === "pill") rowPills[r] = rowPills[r]! + 1;
  };
  const recomputeRowUsed = (r: number) => {
    let used = 0;
    rows[r]!.forEach((f, index) => {
      used += (index > 0 ? L.itemGap : 0) + f.w;
    });
    rowUsed[r] = used;
  };
  const truncatePillInRow = (r: number, index: number, maxTextWidth: number) => {
    const f = rows[r]![index]!;
    if (f.item.kind !== "pill") return;
    const text = truncateToWidth(f.text, maxTextWidth, measurePill);
    f.text = text;
    f.w = pillWidth(text);
    recomputeRowUsed(r);
  };

  const placeOverflowOnSecondRow = (f: FlowItem) => {
    const r = maxRows - 1;
    const remaining = () => L.width - rowUsed[r]! - gapBefore(r);
    if (f.item.kind === "pill") {
      const optional = f.item.optional;
      const needed = optional ? L.minOptionalWidth : 120;
      if (pillsIn(r) >= 2) return;
      const room = remaining();
      if (room < needed) return;
      const text = truncateToWidth(
        f.item.text,
        Math.min(maxPillText, room - L.pillPadX * 2),
        measurePill,
      );
      if (text.length === 0) return;
      addToRow(r, { item: f.item, text, w: pillWidth(text) });
      return;
    }
    // Host line: keep it; if it does not fit, shorten the last pill on the row.
    let room = remaining();
    if (room < L.minHostWidth) {
      const row = rows[r]!;
      for (let index = row.length - 1; index >= 0; index -= 1) {
        if (row[index]!.item.kind !== "pill") continue;
        const deficit = L.minHostWidth - room;
        const textNow = Math.round(measurePill(row[index]!.text));
        const target = Math.max(60, textNow - deficit);
        truncatePillInRow(r, index, target);
        break;
      }
      room = remaining();
    }
    if (room < 48) return;
    const text = truncateToWidth(f.item.text, room, measureHost);
    if (text.length === 0) return;
    addToRow(r, { item: f.item, text, w: hostWidth(text) });
  };

  for (const f of flowItems) {
    if (rows.length === 0) {
      rows.push([]);
      rowUsed.push(0);
      rowPills.push(0);
    }
    const r = currentRow();
    const blockedByPillCap = f.item.kind === "pill" && pillsIn(r) >= 2;
    if (!blockedByPillCap && fits(r, f)) {
      addToRow(r, f);
      continue;
    }
    if (rows.length < maxRows) {
      rows.push([]);
      rowUsed.push(0);
      rowPills.push(0);
      addToRow(maxRows - 1, f);
      continue;
    }
    placeOverflowOnSecondRow(f);
  }

  const ops: PosterOp[] = [];
  const placements: PosterInfoPlacement[][] = [];
  rows.forEach((row, rowIndex) => {
    let x = L.x;
    const top = rowTops[rowIndex]!;
    const rowPlacements: PosterInfoPlacement[] = [];
    for (const f of row) {
      const h = L.rowHeight;
      if (f.item.kind === "pill") {
        const tone = f.item.tone;
        const fill = tone === "amber" ? C.amberSoft : tone === "pink" ? C.pink : C.card;
        const textColor = tone === "amber" ? C.amberInk : tone === "pink" ? C.pinkInk : C.ink2;
        const radius = h / 2;
        ops.push({ op: "roundRect", x, y: top, w: f.w, h, radius, fill });
        if (tone !== "pink") {
          const stroke = roundedStroke(x, top, f.w, h, radius);
          ops.push({
            op: "roundRectStroke",
            x: stroke.x,
            y: stroke.y,
            w: stroke.w,
            h: stroke.h,
            radius: stroke.r,
            color: tone === "amber" ? C.amberBorder : C.line,
            lineWidth: 2,
          });
        }
        ops.push({
          op: "text",
          text: f.text,
          x: x + L.pillPadX,
          top: lineTextTop(top, h, L.pillFont.size),
          font: L.pillFont,
          color: textColor,
          alpha: 1,
        });
        rowPlacements.push({
          kind: "pill",
          tone,
          text: f.text,
          x,
          y: top,
          w: f.w,
          h,
          row: rowIndex,
        });
      } else {
        ops.push({
          op: "text",
          text: f.text,
          x,
          top: lineTextTop(top, h, L.hostFont.size),
          font: L.hostFont,
          color: C.muted,
          alpha: 1,
        });
        rowPlacements.push({
          kind: "host",
          tone: null,
          text: f.text,
          x,
          y: top,
          w: f.w,
          h,
          row: rowIndex,
        });
      }
      x += f.w + L.itemGap;
    }
    placements.push(rowPlacements);
  });

  return { rows, ops, placements };
}

/**
 * Lays out a poster model into drawing ops and measured facts. Throws
 * `PosterLayoutError` when the QR link is too long for the code area or the
 * readable URL cannot fit its three lines.
 */
export function layoutPoster(model: PosterModel, measurer: PosterMeasurer): PosterLayout {
  const ops: PosterOp[] = [];
  const L = POSTER_LAYOUT;
  const measure = (text: string, font: PosterFont) => measurer.measureText(text, font);

  // Background + deterministic sparse paper-texture dots (first layer).
  ops.push({ op: "rect", x: 0, y: 0, w: L.width, h: L.height, color: C.bg });
  const rand = mulberry32(model.textureSeed);
  const dotCount = 1600 + Math.floor(rand() * 1001);
  for (let i = 0; i < dotCount; i += 1) {
    const x = Math.floor(rand() * L.width);
    const y = Math.floor(rand() * L.height);
    const small = rand() < 0.7;
    const color = rand() < 0.5 ? "#F2E8D4" : "#EEE2CA";
    const size = small ? 1 : 2;
    ops.push({ op: "rect", x, y, w: size, h: size, color });
  }

  // ① Brand header.
  const H = L.header;
  const markR = H.markSize / 2;
  ops.push({
    op: "circle",
    cx: H.markCenterX,
    cy: H.markCenterY,
    radius: markR,
    color: C.amber,
    alpha: 1,
  });
  const markScale = Math.min(1.9, Math.max(0.8, H.markSize / 34));
  const mapX = (lx: number) => H.markCenterX + (lx - 10) * markScale;
  const mapY = (ly: number) => H.markCenterY + (ly - 9) * markScale;
  const barWidth = Math.round(2.4 * markScale * 100) / 100;
  const brandMarkSegments: readonly (readonly [number, number, number, number])[] = [
    [2, 15, 7, 4],
    [7, 4, 10, 10],
    [10, 10, 13, 4],
    [13, 4, 18, 15],
  ];
  for (const [x1, y1, x2, y2] of brandMarkSegments) {
    ops.push({
      op: "line",
      x1: mapX(x1),
      y1: mapY(y1),
      x2: mapX(x2),
      y2: mapY(y2),
      color: C.ink,
      width: barWidth,
      alpha: 1,
    });
  }
  const brandFont: PosterFont = { size: H.brandSize, weight: H.brandWeight };
  ops.push({
    op: "text",
    text: H.brand,
    x: H.brandX,
    top: lineTextTop(H.brandLineTop, H.brandLineHeight, H.brandSize),
    font: brandFont,
    color: C.ink,
    alpha: 1,
  });
  const brandWidth = measure(H.brand, brandFont);
  const badgeFont: PosterFont = { size: H.badgeSize, weight: H.badgeWeight };
  const badgeMaxText = Math.floor(
    L.margin + L.contentWidth - (H.brandX + brandWidth + 24) - H.badgePadX * 2,
  );
  if (badgeMaxText > 0) {
    const badgeText = truncateToWidth(model.badge, badgeMaxText, (t) => measure(t, badgeFont));
    if (badgeText.length > 0) {
      const badgeW = Math.round(measure(badgeText, badgeFont) + H.badgePadX * 2);
      const badgeX = L.margin + L.contentWidth - badgeW;
      const badgeY = H.markCenterY - H.badgeHeight / 2;
      const badgeRadius = H.badgeHeight / 2;
      ops.push({
        op: "roundRect",
        x: badgeX,
        y: badgeY,
        w: badgeW,
        h: H.badgeHeight,
        radius: badgeRadius,
        fill: C.amberSoft,
      });
      const stroke = roundedStroke(badgeX, badgeY, badgeW, H.badgeHeight, badgeRadius);
      ops.push({
        op: "roundRectStroke",
        x: stroke.x,
        y: stroke.y,
        w: stroke.w,
        h: stroke.h,
        radius: stroke.r,
        color: C.amberBorder,
        lineWidth: 2,
      });
      ops.push({
        op: "text",
        text: badgeText,
        x: badgeX + H.badgePadX,
        top: lineTextTop(badgeY, H.badgeHeight, H.badgeSize),
        font: badgeFont,
        color: C.amberInk,
        alpha: 1,
      });
    }
  }
  ops.push({ op: "rect", x: L.margin, y: H.rule1Y, w: L.contentWidth, h: H.rule1H, color: C.ink });
  ops.push({ op: "rect", x: L.margin, y: H.rule2Y, w: L.contentWidth, h: H.rule2H, color: C.ink });

  // ② Cover block (gradient + two decor circles + monogram + type pill).
  const CV = L.cover;
  const palette = model.cover.palette;
  ops.push({
    op: "roundRect",
    x: CV.x,
    y: CV.y,
    w: CV.w,
    h: CV.h,
    radius: CV.radius,
    fill: {
      x0: CV.x,
      y0: CV.y,
      x1: CV.x + CV.w,
      y1: CV.y + CV.h,
      stops: [
        [0, palette.from],
        [1, palette.to],
      ] as const,
    },
  });
  ops.push({
    op: "circle",
    cx: CV.x + CV.w - CV.decorDot.offsetRight,
    cy: CV.y + CV.decorDot.offsetTop,
    radius: CV.decorDot.radius,
    color: palette.dot,
    alpha: CV.decorDot.alpha,
  });
  ops.push({
    op: "circle",
    cx: CV.x + CV.decorGlow.offsetLeft,
    cy: CV.y + CV.h - CV.decorGlow.offsetBottom,
    radius: CV.decorGlow.radius,
    color: palette.glow,
    alpha: CV.decorGlow.alpha,
  });
  const monogramFont: PosterFont = { size: CV.monogramSize, weight: CV.monogramWeight };
  const monogramW = measure(model.cover.initial, monogramFont);
  ops.push({
    op: "text",
    text: model.cover.initial,
    x: Math.round(CV.x + CV.w - CV.monogramRight - monogramW),
    top: CV.monogramTop,
    font: monogramFont,
    color: palette.ink,
    alpha: CV.monogramAlpha,
  });
  const typeFont: PosterFont = { size: CV.typePillFont.size, weight: CV.typePillFont.weight };
  const typeText = truncateToWidth(
    model.cover.typeLabel,
    CV.w - CV.typePillInset * 2 - CV.typePillPadX * 2,
    (t) => measure(t, typeFont),
  );
  if (typeText.length > 0) {
    const typeX = CV.x + CV.typePillInset;
    const typeY = CV.y + CV.typePillInset;
    const typeW = Math.round(measure(typeText, typeFont) + CV.typePillPadX * 2);
    ops.push({
      op: "roundRect",
      x: typeX,
      y: typeY,
      w: typeW,
      h: CV.typePillHeight,
      radius: CV.typePillHeight / 2,
      fill: C.card,
    });
    ops.push({
      op: "text",
      text: typeText,
      x: typeX + CV.typePillPadX,
      top: lineTextTop(typeY, CV.typePillHeight, CV.typePillFont.size),
      font: typeFont,
      color: C.amberInk,
      alpha: 1,
    });
  }

  // ③ Title.
  const T = L.title;
  const titleSpec = model.kind === "place" ? T.place : T.activity;
  const titleFont: PosterFont = { size: titleSpec.size, weight: T.weight };
  const titleLines = wrapLines(model.title, T.width, T.maxLines, (t) => measure(t, titleFont));
  titleLines.forEach((line, index) => {
    ops.push({
      op: "text",
      text: line,
      x: T.x,
      top: lineTextTop(T.y + index * titleSpec.lineHeight, titleSpec.lineHeight, titleSpec.size),
      font: titleFont,
      color: C.ink,
      alpha: 1,
    });
  });
  const titleBottom = T.y + titleLines.length * titleSpec.lineHeight;

  // ④ Info pills + host line.
  const infoFlow = layoutInfo(model.info, measurer);
  ops.push(...infoFlow.ops);

  // ⑤ Description (skipped entirely when empty; the QR stays anchored).
  const D = L.description;
  const descFont: PosterFont = { size: D.size, weight: D.weight };
  const descriptionLines = wrapLines(model.description, D.width, D.maxLines, (t) =>
    measure(t, descFont),
  );
  descriptionLines.forEach((line, index) => {
    ops.push({
      op: "text",
      text: line,
      x: D.x,
      top: lineTextTop(D.y + index * D.lineHeight, D.lineHeight, D.size),
      font: descFont,
      color: C.ink2,
      alpha: 1,
    });
  });
  const descriptionBottom =
    descriptionLines.length === 0 ? D.y : D.y + descriptionLines.length * D.lineHeight;

  // ⑥ QR card + right text block.
  const qrPlan = planQr(model.url);
  if (!qrPlan.ok) throw new PosterLayoutError(qrPlan.reason);
  const plan: QrRenderPlan = qrPlan.plan;
  const Q = L.qrCard;
  ops.push({
    op: "roundRect",
    x: Q.x,
    y: Q.y,
    w: Q.size,
    h: Q.size,
    radius: Q.radius,
    fill: C.card,
  });
  const qrStroke = roundedStroke(Q.x, Q.y, Q.size, Q.size, Q.radius);
  ops.push({
    op: "roundRectStroke",
    x: qrStroke.x,
    y: qrStroke.y,
    w: qrStroke.w,
    h: qrStroke.h,
    radius: qrStroke.r,
    color: C.line,
    lineWidth: Q.strokeWidth,
  });
  for (let row = 0; row < plan.matrix.size; row += 1) {
    for (let col = 0; col < plan.matrix.size; col += 1) {
      if (!plan.matrix.isDark(row, col)) continue;
      ops.push({
        op: "rect",
        x: plan.darkX + col * plan.box,
        y: plan.darkY + row * plan.box,
        w: plan.box,
        h: plan.box,
        color: C.ink,
      });
    }
  }

  const R = L.right;
  const hintFont: PosterFont = { size: R.hintSize, weight: R.hintWeight };
  const hintText = truncateToWidth(model.qrHint, R.width, (t) => measure(t, hintFont));
  ops.push({
    op: "text",
    text: hintText,
    x: R.x,
    top: lineTextTop(R.hintY, R.hintLineHeight, R.hintSize),
    font: hintFont,
    color: C.ink,
    alpha: 1,
  });

  let urlLines: string[] | null = null;
  let urlFontSize: number | null = null;
  let urlLineHeight = 0;
  for (const candidate of R.urlFonts) {
    const font: PosterFont = { size: candidate.size, weight: R.urlWeight };
    const lines = wrapUrlLines(model.url, R.width, R.urlMaxLines, (t) => measure(t, font));
    if (lines === null) continue;
    const top = R.urlBottom - lines.length * candidate.lineHeight;
    if (top < R.urlMinTop) continue;
    urlLines = lines;
    urlFontSize = candidate.size;
    urlLineHeight = candidate.lineHeight;
    break;
  }
  if (urlLines === null || urlFontSize === null) throw new PosterLayoutError("url_too_long");
  const urlTop = R.urlBottom - urlLines.length * urlLineHeight;
  const urlFont: PosterFont = { size: urlFontSize, weight: R.urlWeight };
  urlLines.forEach((line, index) => {
    ops.push({
      op: "text",
      text: line,
      x: R.x,
      top: lineTextTop(urlTop + index * urlLineHeight, urlLineHeight, urlFontSize),
      font: urlFont,
      color: C.amberInk,
      alpha: 1,
    });
  });

  const signFont: PosterFont = { size: R.signSize, weight: R.signWeight };
  model.signLines.forEach((line, index) => {
    const lineTop = R.signLineTops[index] ?? R.signLineTops[0]!;
    ops.push({
      op: "text",
      text: line,
      x: R.x,
      top: lineTextTop(lineTop, R.signLineHeight, R.signSize),
      font: signFont,
      color: C.muted,
      alpha: 1,
    });
  });

  // ⑦ Footer row on the bottom bleed band.
  const F = L.footer;
  const leftFont: PosterFont = { size: F.leftSize, weight: F.leftWeight };
  const rightFont: PosterFont = { size: F.rightSize, weight: F.rightWeight };
  const leftText = truncateToWidth(model.footerLeft, 260, (t) => measure(t, leftFont));
  const rightText = truncateToWidth(model.footerRight, 400, (t) => measure(t, rightFont));
  const leftW = measure(leftText, leftFont);
  const rightW = measure(rightText, rightFont);
  ops.push({
    op: "text",
    text: leftText,
    x: F.leftX,
    top: lineTextTop(F.y, F.lineHeight, F.leftSize),
    font: leftFont,
    color: C.muted,
    alpha: 1,
  });
  ops.push({
    op: "text",
    text: rightText,
    x: Math.round(F.rightX - rightW),
    top: lineTextTop(F.y, F.lineHeight, F.rightSize),
    font: rightFont,
    color: C.muted,
    alpha: 1,
  });
  const lineStart = Math.round(F.leftX + leftW + F.lineGap);
  const lineEnd = Math.round(F.rightX - rightW - F.lineGap);
  if (lineEnd - lineStart >= F.minLineWidth) {
    ops.push({
      op: "rect",
      x: lineStart,
      y: Math.round(F.y + F.lineHeight / 2) - 1,
      w: lineEnd - lineStart,
      h: 2,
      color: C.line,
    });
  }
  const footerBottom = F.y + F.lineHeight;

  return {
    model,
    ops,
    titleLines,
    titleBottom,
    infoRows: infoFlow.placements,
    descriptionLines,
    descriptionBottom,
    urlLines,
    urlFontSize,
    urlTop,
    urlBottom: R.urlBottom,
    qr: {
      cardX: Q.x,
      cardY: Q.y,
      cardSize: Q.size,
      cardRadius: Q.radius,
      level: plan.level,
      moduleCount: plan.matrix.size,
      box: plan.box,
      quiet: plan.quiet,
      drawnSize: plan.drawnSize,
      offset: plan.offset,
      darkX: plan.darkX,
      darkY: plan.darkY,
    },
    footerBottom,
  };
}
