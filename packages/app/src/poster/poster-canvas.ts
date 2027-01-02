/**
 * Share poster canvas rendering and PNG encoding (task #63, "号外头版").
 *
 * - `CanvasPosterRenderer` draws the layout display list onto an
 *   `OffscreenCanvas` (1080×1440 points, `convertToBlob` PNG at scale 1) and
 *   `renderPoster(model)` returns the PNG bytes + data URL. It only uses vector
 *   shapes, rectangles and text (no `drawImage`), so it behaves the same on
 *   Web and on NSH's native hosts.
 * - Pure text/layout calculation lives in `poster-layout.ts`.
 * - Everything is drawn in the fixed warm "周末号外" palette (static values,
 *   independent of the user's runtime theme or the runtime appearance customization).
 *
 * Frozen surface (task #85, `docs/design/share-poster.md`): the share poster
 * keeps the fixed warm "号外头版" brand style — never read the runtime theme,
 * dark mode or runtime appearance customization here, and do not add platform or theme
 * branches to layout/drawing. New platforms belong in the `poster-export-*.ts`
 * adapters; any new visual requirement needs review before changing this file.
 */

import { OffscreenCanvas, type CanvasGradient, type CanvasRenderingContext2D } from "nsh";
import { POSTER_COPY } from "../core/messages";
import type { PosterModel } from "./poster";
import type { PosterArtifact } from "./poster-export";
import {
  layoutPoster,
  POSTER_LAYOUT,
  PosterLayoutError,
  type PosterFill,
  type PosterFont,
  type PosterLayout,
  type PosterLayoutErrorCode,
  type PosterMeasurer,
  type PosterOp,
} from "./poster-layout";

export interface PosterRenderer extends PosterMeasurer {
  fillRect(x: number, y: number, w: number, h: number, color: string): void;
  fillRoundRect(x: number, y: number, w: number, h: number, radius: number, fill: PosterFill): void;
  strokeRoundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    color: string,
    lineWidth: number,
  ): void;
  circle(cx: number, cy: number, radius: number, color: string, alpha: number): void;
  strokeLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    width: number,
    alpha: number,
  ): void;
  fillText(
    text: string,
    x: number,
    top: number,
    font: PosterFont,
    color: string,
    alpha: number,
  ): void;
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';

function cssFont(font: PosterFont): string {
  return `${font.weight} ${font.size}px ${FONT_STACK}`;
}

/** Default `PosterRenderer` over an NSH/Web 2D canvas context. */
export class CanvasPosterRenderer implements PosterRenderer {
  readonly #ctx: CanvasRenderingContext2D;

  constructor(ctx: CanvasRenderingContext2D) {
    this.#ctx = ctx;
    const ctxAny = ctx as unknown as { textAlign?: string };
    if ("textAlign" in ctxAny) ctxAny.textAlign = "left";
  }

  #paint(fill: PosterFill): string | CanvasGradient {
    if (typeof fill === "string") return fill;
    const gradient = this.#ctx.createLinearGradient(fill.x0, fill.y0, fill.x1, fill.y1);
    for (const [offset, color] of fill.stops) gradient.addColorStop(offset, color);
    return gradient;
  }

  measureText(text: string, font: PosterFont): number {
    this.#ctx.font = cssFont(font);
    return this.#ctx.measureText(text).width;
  }

  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    this.#ctx.globalAlpha = 1;
    this.#ctx.fillStyle = color;
    this.#ctx.fillRect(x, y, w, h);
  }

  fillRoundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    fill: PosterFill,
  ): void {
    this.#ctx.globalAlpha = 1;
    this.#ctx.fillStyle = this.#paint(fill);
    this.#ctx.beginPath();
    this.#ctx.roundRect(x, y, w, h, radius);
    this.#ctx.fill();
  }

  strokeRoundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    color: string,
    lineWidth: number,
  ): void {
    this.#ctx.globalAlpha = 1;
    this.#ctx.strokeStyle = color;
    this.#ctx.lineWidth = lineWidth;
    this.#ctx.beginPath();
    this.#ctx.roundRect(x, y, w, h, radius);
    this.#ctx.stroke();
  }

  circle(cx: number, cy: number, radius: number, color: string, alpha: number): void {
    this.#ctx.globalAlpha = alpha;
    this.#ctx.fillStyle = color;
    this.#ctx.beginPath();
    this.#ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    this.#ctx.fill();
    this.#ctx.globalAlpha = 1;
  }

  strokeLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    width: number,
    alpha: number,
  ): void {
    this.#ctx.globalAlpha = alpha;
    this.#ctx.strokeStyle = color;
    this.#ctx.lineWidth = width;
    this.#ctx.lineCap = "round";
    this.#ctx.beginPath();
    this.#ctx.moveTo(x1, y1);
    this.#ctx.lineTo(x2, y2);
    this.#ctx.stroke();
    this.#ctx.lineCap = "butt";
    this.#ctx.globalAlpha = 1;
  }

  fillText(
    text: string,
    x: number,
    top: number,
    font: PosterFont,
    color: string,
    alpha: number,
  ): void {
    this.#ctx.globalAlpha = alpha;
    this.#ctx.fillStyle = color;
    this.#ctx.font = cssFont(font);
    this.#ctx.textBaseline = "top";
    this.#ctx.fillText(text, x, top);
    this.#ctx.globalAlpha = 1;
  }
}

export function drawPosterOps(ops: readonly PosterOp[], renderer: PosterRenderer): void {
  for (const op of ops) {
    switch (op.op) {
      case "rect":
        renderer.fillRect(op.x, op.y, op.w, op.h, op.color);
        break;
      case "roundRect":
        renderer.fillRoundRect(op.x, op.y, op.w, op.h, op.radius, op.fill);
        break;
      case "roundRectStroke":
        renderer.strokeRoundRect(op.x, op.y, op.w, op.h, op.radius, op.color, op.lineWidth);
        break;
      case "circle":
        renderer.circle(op.cx, op.cy, op.radius, op.color, op.alpha);
        break;
      case "line":
        renderer.strokeLine(op.x1, op.y1, op.x2, op.y2, op.color, op.width, op.alpha);
        break;
      case "text":
        renderer.fillText(op.text, op.x, op.top, op.font, op.color, op.alpha);
        break;
    }
  }
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Pure base64 encoder for PNG bytes (chunked; no call-stack limits).
 *
 * `chunkSize` must be a multiple of 3: each chunk is encoded independently and
 * padded at its own end, so a non-aligned boundary would emit `=` mid-stream
 * and shift every following quantum (#66).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  const chunkSize = 0x7fe0; // 32736 = 3 × 10912
  for (let start = 0; start < bytes.length; start += chunkSize) {
    const end = Math.min(bytes.length, start + chunkSize);
    let chunk = "";
    for (let i = start; i < end; i += 3) {
      const b0 = bytes[i]!;
      const b1 = i + 1 < end ? bytes[i + 1] : undefined;
      const b2 = i + 2 < end ? bytes[i + 2] : undefined;
      chunk += BASE64_ALPHABET[b0 >> 2]!;
      chunk += BASE64_ALPHABET[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)]!;
      chunk += b1 === undefined ? "=" : BASE64_ALPHABET[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)]!;
      chunk += b2 === undefined ? "=" : BASE64_ALPHABET[b2 & 63]!;
    }
    out += chunk;
  }
  return out;
}

/** True when `bytes` is a 1080×1440 PNG. */
export function isPosterPng(bytes: Uint8Array): boolean {
  if (bytes.length < 33) return false;
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkType = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  if (chunkType !== "IHDR") return false;
  return view.getUint32(16) === POSTER_LAYOUT.width && view.getUint32(20) === POSTER_LAYOUT.height;
}

export function posterErrorMessage(code: PosterLayoutErrorCode | PosterRenderFailureCode): string {
  switch (code) {
    case "qr_too_long":
      return POSTER_COPY.qrTooLong;
    case "qr_too_dense":
      return POSTER_COPY.qrTooDense;
    case "url_too_long":
      return POSTER_COPY.urlTooLong;
    default:
      return POSTER_COPY.renderFailed;
  }
}

export type PosterRenderFailureCode = "canvas_unavailable" | "encode_failed" | "invalid_png";

export type PosterRenderResult =
  | { ok: true; artifact: PosterArtifact; layout: PosterLayout }
  | { ok: false; code: PosterLayoutErrorCode | PosterRenderFailureCode; message: string };

/**
 * Renders `model` to a 1080×1440 PNG through NSH's `OffscreenCanvas`
 * (`convertToBlob` at scale 1). Never throws: layout/QR/encode failures come
 * back as `{ ok: false, code, message }`.
 */
export async function renderPoster(model: PosterModel): Promise<PosterRenderResult> {
  let canvas: OffscreenCanvas;
  let ctx: CanvasRenderingContext2D;
  try {
    canvas = new OffscreenCanvas(POSTER_LAYOUT.width, POSTER_LAYOUT.height);
    ctx = canvas.getContext("2d");
    if (ctx === null || ctx === undefined) {
      return {
        ok: false,
        code: "canvas_unavailable",
        message: posterErrorMessage("canvas_unavailable"),
      };
    }
  } catch {
    return {
      ok: false,
      code: "canvas_unavailable",
      message: posterErrorMessage("canvas_unavailable"),
    };
  }
  const renderer = new CanvasPosterRenderer(ctx);
  let layout: PosterLayout;
  try {
    layout = layoutPoster(model, renderer);
  } catch (error) {
    if (error instanceof PosterLayoutError) {
      return { ok: false, code: error.code, message: posterErrorMessage(error.code) };
    }
    return {
      ok: false,
      code: "canvas_unavailable",
      message: posterErrorMessage("canvas_unavailable"),
    };
  }
  try {
    drawPosterOps(layout.ops, renderer);
  } catch {
    return {
      ok: false,
      code: "canvas_unavailable",
      message: posterErrorMessage("canvas_unavailable"),
    };
  }
  try {
    const blob = await canvas.convertToBlob({ type: "image/png", scale: 1 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!isPosterPng(bytes)) {
      return {
        ok: false,
        code: "invalid_png",
        message: posterErrorMessage("invalid_png"),
      };
    }
    return {
      ok: true,
      artifact: {
        dataUrl: `data:image/png;base64,${bytesToBase64(bytes)}`,
        bytes,
        fileName: model.fileName,
      },
      layout,
    };
  } catch {
    return {
      ok: false,
      code: "encode_failed",
      message: posterErrorMessage("encode_failed"),
    };
  }
}
