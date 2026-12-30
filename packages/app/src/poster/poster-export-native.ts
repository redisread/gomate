/**
 * Native export host for share posters (#64): the platform half of
 * `poster-export.ts`, registered by the mobile app shell.
 *
 * - iOS / Android save: system photo library through the `gomate-native`
 *   nshm (`PosterAlbum.saveImageToAlbum`)
 * - share: `nsh-extra` Share sheet over a PNG written to the app's export
 *   directory (iOS and Android)
 * - copy: `Clipboard.writeImage` on iOS; Android stays off until verified on a
 *   device
 *
 * Native modules are passed in by the app shell so this file has no native
 * imports and stays type-checked by the web app as well. Every failure resolves
 * `{ ok: false, message }` with readable Chinese copy; nothing throws.
 */

import type {
  PosterActionResult,
  PosterArtifact,
  PosterExportCapabilities,
  PosterExportHost,
  PosterPlatform,
} from "./poster-export";

const EXPORTS_DIR = "exports";
const MAX_FILE_NAME_LENGTH = 120;
const MAX_EXPORT_BYTES = 8 * 1024 * 1024;

export interface NativeShareContent {
  text?: string;
  files: string[];
}

export interface NativeShareResult {
  action: "shared" | "dismissed";
  target?: string | null;
}

export interface NativePosterExportDeps {
  /** `platform.os` from `nsh`: `"ios"`, `"android"`, ... */
  platformOs: string;
  /** `process.dataDir`: the app's data directory, absolute; `null` if none. */
  dataDir: string | null;
  mkdir(path: string, options?: { recursive?: boolean } | null): Promise<void>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  share?(content: NativeShareContent): Promise<NativeShareResult>;
  clipboardWriteImage?(src: string): Promise<void>;
  saveToAlbum?(dataUrl: string, fileName: string): Promise<void>;
}

function posterPlatformFor(os: string): PosterPlatform {
  return os === "ios" || os === "android" ? os : "web";
}

function nativePosterCapabilities(
  platform: PosterPlatform,
  clipboardAvailable: boolean,
): PosterExportCapabilities {
  switch (platform) {
    case "ios":
      return { save: true, share: true, copy: clipboardAvailable };
    case "android":
      // Android clipboard image copy stays off until verified on a device.
      return { save: true, share: true, copy: false };
    default:
      return { save: false, share: false, copy: false };
  }
}

function sanitizePosterFileName(fileName: string): string {
  const base = typeof fileName === "string" ? (fileName.split(/[\\/]/).pop() ?? "") : "";
  const mapped = base.replace(/[^A-Za-z0-9._-]/g, "-");
  const trimmed = mapped.replace(/^[._-]+|[._-]+$/g, "");
  if (!trimmed) return "gomate-poster.png";
  let name = trimmed.toLowerCase().endsWith(".png") ? trimmed : `${trimmed}.png`;
  if (name.length > MAX_FILE_NAME_LENGTH) {
    const stem = name.slice(0, -4);
    const cut = stem.slice(0, MAX_FILE_NAME_LENGTH - 4).replace(/[._-]+$/g, "");
    name = cut ? `${cut}.png` : "gomate-poster.png";
  }
  return name;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return [typeof code === "string" ? code : "", error.message].filter(Boolean).join(" ");
  }
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const record = error as { code?: unknown; message?: unknown };
    const code = typeof record.code === "string" ? record.code : "";
    const message = typeof record.message === "string" ? record.message : "";
    if (code || message) return [code, message].filter(Boolean).join(" ");
    try {
      return JSON.stringify(error);
    } catch {
      return "";
    }
  }
  return error == null ? "" : String(error);
}

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code.toUpperCase();
  }
  return "";
}

function albumSaveErrorMessage(error: unknown, platform: PosterPlatform): string {
  const text = errorText(error).toLowerCase();
  const code = errorCode(error);
  const permissionDenied =
    text.includes("permission-denied") ||
    code === "ERR_ACCESS_DENIED" ||
    text.includes("err_access_denied") ||
    text.includes("not granted");
  if (permissionDenied) {
    return platform === "android"
      ? "没有存储权限，无法保存到相册，请在系统设置中授予存储权限"
      : "没有相册权限，请在系统设置中允许 GoMate 添加照片";
  }
  if (
    text.includes("unsupported-platform") ||
    code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM" ||
    text.includes("err_feature_unavailable_on_platform")
  ) {
    return platform === "android"
      ? "当前系统版本不支持保存到相册（需 Android 10 或更高版本）"
      : "当前设备不支持保存到相册";
  }
  if (text.includes("invalid-image")) return "海报图片无效，请重新生成";
  if (text.includes("invalid-filename")) return "海报文件名无效，请重新生成";
  if (text.includes("timeout")) return "等待相册权限超时，请重试";
  return "保存到相册失败，请稍后重试";
}

function shareErrorMessage(error: unknown): string {
  const text = errorText(error).toLowerCase();
  const code = errorCode(error);
  if (
    code === "ERR_ACCESS_DENIED" ||
    text.includes("err_access_denied") ||
    text.includes("not granted") ||
    text.includes("permission")
  ) {
    return "没有分享权限，无法分享海报，请检查系统设置";
  }
  if (
    code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM" ||
    text.includes("err_feature_unavailable_on_platform")
  ) {
    return "当前设备不支持系统分享";
  }
  return "分享海报失败，请稍后重试";
}

function fileErrorMessage(error: unknown): string {
  const text = errorText(error).toLowerCase();
  const code = errorCode(error);
  if (
    code === "ERR_ACCESS_DENIED" ||
    text.includes("err_access_denied") ||
    text.includes("eacces") ||
    text.includes("permission")
  ) {
    return "没有权限读取海报文件，无法分享";
  }
  if (
    code === "ENOSPC" ||
    text.includes("enospc") ||
    text.includes("no space") ||
    text.includes("quota")
  ) {
    return "存储空间不足，无法准备分享文件";
  }
  return "准备分享文件失败，请稍后重试";
}

function copyErrorMessage(error: unknown): string {
  const text = errorText(error).toLowerCase();
  const code = errorCode(error);
  if (
    code === "ERR_ACCESS_DENIED" ||
    text.includes("err_access_denied") ||
    text.includes("not granted") ||
    text.includes("permission")
  ) {
    return "没有剪贴板权限，无法复制图片";
  }
  if (
    code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM" ||
    text.includes("err_feature_unavailable_on_platform")
  ) {
    return "当前设备不支持复制图片";
  }
  return "复制图片失败，请稍后重试";
}

export function createNativePosterExportHost(deps: NativePosterExportDeps): PosterExportHost {
  const platform = posterPlatformFor(deps.platformOs);
  const clipboardAvailable = typeof deps.clipboardWriteImage === "function";
  const capabilities = nativePosterCapabilities(platform, clipboardAvailable);
  const dataDir = deps.dataDir ? deps.dataDir.replace(/\/+$/, "") : "";
  const exportsDir = dataDir ? `${dataDir}/${EXPORTS_DIR}` : null;

  async function prepareShareFile(
    artifact: PosterArtifact,
  ): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
    if (!exportsDir) {
      return { ok: false, message: "无法访问应用存储目录，暂时无法分享海报" };
    }
    if (!artifact || !artifact.bytes || artifact.bytes.length === 0) {
      return { ok: false, message: "海报图片无效，请重新生成" };
    }
    if (artifact.bytes.length > MAX_EXPORT_BYTES) {
      return { ok: false, message: "海报文件过大，无法保存或分享" };
    }
    const path = `${exportsDir}/${sanitizePosterFileName(artifact.fileName)}`;
    try {
      await deps.mkdir(exportsDir, { recursive: true });
      await deps.writeFile(path, artifact.bytes);
      return { ok: true, path };
    } catch (error) {
      return { ok: false, message: fileErrorMessage(error) };
    }
  }

  async function saveToAlbum(artifact: PosterArtifact): Promise<PosterActionResult> {
    if (!deps.saveToAlbum) return { ok: false, message: "当前设备不支持保存到相册" };
    if (typeof artifact?.dataUrl !== "string" || artifact.dataUrl.length === 0) {
      return { ok: false, message: "海报图片无效，请重新生成" };
    }
    try {
      await deps.saveToAlbum(artifact.dataUrl, sanitizePosterFileName(artifact.fileName));
      return { ok: true, message: "已保存到相册" };
    } catch (error) {
      return { ok: false, message: albumSaveErrorMessage(error, platform) };
    }
  }

  return {
    capabilities,
    async save(artifact: PosterArtifact): Promise<PosterActionResult> {
      if (!capabilities.save) return { ok: false, message: "当前设备不支持保存海报" };
      return saveToAlbum(artifact);
    },
    async share(artifact: PosterArtifact, text: string): Promise<PosterActionResult> {
      if (!capabilities.share || !deps.share) {
        return { ok: false, message: "当前设备不支持系统分享" };
      }
      const prepared = await prepareShareFile(artifact);
      if (!prepared.ok) return prepared;
      if (typeof text !== "string") text = "";
      try {
        await deps.share({ files: [prepared.path], ...(text.length > 0 ? { text } : {}) });
        return { ok: true };
      } catch (error) {
        return { ok: false, message: shareErrorMessage(error) };
      }
    },
    async copy(artifact: PosterArtifact): Promise<PosterActionResult> {
      if (!capabilities.copy || !deps.clipboardWriteImage) {
        return { ok: false, message: "当前设备不支持复制图片" };
      }
      if (typeof artifact?.dataUrl !== "string" || artifact.dataUrl.length === 0) {
        return { ok: false, message: "海报图片无效，请重新生成" };
      }
      try {
        await deps.clipboardWriteImage(artifact.dataUrl);
        return { ok: true, message: "已复制图片" };
      } catch (error) {
        return { ok: false, message: copyErrorMessage(error) };
      }
    },
  };
}
