/**
 * Avatar pick validation and re-encoding (shared by Web and native hosts).
 *
 * Picker.pickImages already converts HEIC/TIFF to JPEG and scales oversized
 * images down (natively on NSH's own hosts); this module then:
 * - rejects GIF and other unsupported picks with a specific issue before any
 *   upload attempt;
 * - on the web, re-encodes the image through an OffscreenCanvas to a ≤512px
 *   PNG (stripping EXIF/GPS/text metadata in the client, not only for large
 *   files). NSH's `OffscreenCanvas.convertToBlob` currently encodes PNG only
 *   (nsh-core 0.10.1 `ImageFormat`), so the prepared upload is PNG;
 * - on NSH's native hosts (iOS, Android), uploads the picker's bytes
 *   as they are. There `drawImage` loads the image asynchronously and a
 *   `convertToBlob` right after renders an empty (fully transparent) canvas,
 *   so the browser canvas path cannot be used; the native picker has already
 *   scaled and transcoded the photo, and the server strips metadata;
 * - falls back to the original bytes where the web platform cannot render a
 *   canvas (headless test runners);
 * - checks the final bytes are JPEG/PNG/WebP and within 2 MiB.
 */

import { OffscreenCanvas, platform } from "nsh";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MAX_DIMENSION = 512;

export type AvatarImageType = "image/jpeg" | "image/png" | "image/webp";
export type AvatarImageIssue = "unsupported_type" | "decode_failed" | "too_large";

export interface PreparedAvatarImage {
  blob: Blob;
  fileName: string;
  type: AvatarImageType;
  width: number;
  height: number;
}

export type PrepareAvatarResult =
  { ok: true; avatar: PreparedAvatarImage } | { ok: false; issue: AvatarImageIssue };

export interface AvatarPickInput {
  file: File;
  /** Decoded pixel size reported by the picker (orientation applied). */
  size?: { width: number; height: number } | null;
}

function normalizeType(value: string | null | undefined): string {
  const essence = (value ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return essence === "image/jpg" ? "image/jpeg" : essence;
}

function matches(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end; i += 1) out += String.fromCharCode(bytes[i] ?? 0);
  return out;
}

function isGifBytes(bytes: Uint8Array): boolean {
  const head = asciiAt(bytes, 0, 6);
  return head === "GIF87a" || head === "GIF89a";
}

/** Detects JPEG/PNG/WebP from magic bytes. */
export function sniffAvatarType(bytes: Uint8Array): AvatarImageType | null {
  if (matches(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (matches(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (bytes.length >= 12 && asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

function extensionOf(type: AvatarImageType): string {
  if (type === "image/jpeg") return "jpg";
  if (type === "image/png") return "png";
  return "webp";
}

function withExtension(name: string, extension: string): string {
  const base = name.replace(/\.[^./\\]+$/u, "").trim();
  return `${base.length > 0 ? base : "avatar"}.${extension}`;
}

function isFeatureUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === "string" ? candidate.code : "";
  const message = typeof candidate.message === "string" ? candidate.message : "";
  return (
    code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM" ||
    message.includes("ERR_FEATURE_UNAVAILABLE_ON_PLATFORM")
  );
}

type CanvasEncodeResult =
  | { kind: "ok"; blob: Blob; width: number; height: number }
  | { kind: "unavailable" }
  | { kind: "failed" };

async function reencodeThroughCanvas(
  file: File,
  sourceWidth: number,
  sourceHeight: number,
): Promise<CanvasEncodeResult> {
  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    const scale = Math.min(1, AVATAR_MAX_DIMENSION / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    context.drawImage(url, 0, 0, width, height);
    // PNG is the only encoding NSH's canvas renderer produces today; it is
    // lossless, keeps transparency, and carries none of the source metadata.
    const blob = await canvas.convertToBlob({ type: "image/png", scale: 1 });
    // Never accept an empty or non-image encode as a prepared avatar.
    const encoded = new Uint8Array(await blob.arrayBuffer());
    if (encoded.length === 0 || sniffAvatarType(encoded) !== "image/png") {
      return { kind: "failed" };
    }
    return { kind: "ok", blob, width, height };
  } catch (error) {
    return isFeatureUnavailable(error) ? { kind: "unavailable" } : { kind: "failed" };
  } finally {
    if (url !== null) URL.revokeObjectURL(url);
  }
}

/**
 * Validates a picked image and prepares the bytes to upload:
 * unsupported formats (GIF, SVG, …) and undecodable files are reported before
 * any network request; the final payload must be JPEG/PNG/WebP and ≤2 MiB.
 */
export async function prepareAvatarImage(input: AvatarPickInput): Promise<PrepareAvatarResult> {
  const { file } = input;
  const declared = normalizeType(file.type);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, issue: "decode_failed" };
  }

  if (declared === "image/gif" || isGifBytes(bytes)) {
    return { ok: false, issue: "unsupported_type" };
  }
  const sniffed = sniffAvatarType(bytes);
  if (sniffed === null) {
    // A format we cannot read at all: SVG is not an allowed avatar format;
    // HEIC/HEIF (or a browser that could not decode the pick) is reported as
    // unreadable so the user knows to pick a JPG/PNG/WebP.
    if (declared === "image/svg+xml" || !declared.startsWith("image/")) {
      return { ok: false, issue: "unsupported_type" };
    }
    return { ok: false, issue: "decode_failed" };
  }

  const width = input.size?.width ?? 0;
  const height = input.size?.height ?? 0;
  // Only the browser's canvas draws a picked image synchronously. On NSH's
  // native hosts `drawImage` loads the image asynchronously, so converting
  // right after draws an empty (fully transparent) canvas; the native picker
  // has already scaled and transcoded the photo, so upload its bytes as-is
  // and let the server strip metadata.
  if (platform.os === "web" && width > 0 && height > 0) {
    const encoded = await reencodeThroughCanvas(file, width, height);
    if (encoded.kind === "failed") return { ok: false, issue: "decode_failed" };
    if (encoded.kind === "ok") {
      if (encoded.blob.size > AVATAR_MAX_BYTES) return { ok: false, issue: "too_large" };
      return {
        ok: true,
        avatar: {
          blob: encoded.blob,
          fileName: withExtension(file.name, "png"),
          type: "image/png",
          width: encoded.width,
          height: encoded.height,
        },
      };
    }
    // Canvas unavailable on this platform: fall through to the original bytes.
  }

  if (bytes.length > AVATAR_MAX_BYTES) return { ok: false, issue: "too_large" };
  // Keep the picker's own File when its declared type matches the bytes (its
  // bytes stay native for preview and upload); otherwise wrap them with the
  // sniffed type so the multipart part carries the right content type.
  const blob = declared === sniffed ? file : new Blob([bytes], { type: sniffed });
  return {
    ok: true,
    avatar: {
      blob,
      fileName: withExtension(file.name, extensionOf(sniffed)),
      type: sniffed,
      width,
      height,
    },
  };
}
