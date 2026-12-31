/**
 * Share poster export boundary (task #63, contract §D + revision from #64).
 *
 * The shared layer never imports native modules: platforms register a
 * `PosterExportHost` (the native shell registers `gomate-native`'s host from
 * task ②); on the Web a built-in host handles download / Web Share / copy
 * without registration. Capabilities are computed live on every call.
 */

import { POSTER_COPY } from "../core/messages";

export type PosterPlatform = "web" | "ios" | "android";

export interface PosterArtifact {
  dataUrl: string;
  bytes: Uint8Array;
  fileName: string;
}

export type PosterActionResult = { ok: true; message?: string } | { ok: false; message: string };

export interface PosterExportCapabilities {
  save: boolean;
  share: boolean;
  copy: boolean;
}

export interface PosterExportHost {
  /** Fixed matrix a native shell declares; omitted → all true once registered. */
  capabilities?: PosterExportCapabilities;
  save(artifact: PosterArtifact): Promise<PosterActionResult>;
  share(artifact: PosterArtifact, text: string): Promise<PosterActionResult>;
  copy(artifact: PosterArtifact): Promise<PosterActionResult>;
}

interface MiniAnchor {
  href: string;
  download: string;
  rel: string;
  style: { display: string };
  click(): void;
  remove(): void;
}

interface MiniDocument {
  createElement(tag: string): MiniAnchor;
  body?: { appendChild(node: unknown): void } | null;
}

interface MiniNavigator {
  share?: unknown;
  canShare?: unknown;
  clipboard?: { write?: unknown } | null;
}

interface ClipboardItemConstructor {
  new (items: Record<string, Blob>): unknown;
}

function getDocument(): MiniDocument | null {
  const g = globalThis as unknown as { document?: unknown };
  if (typeof g.document !== "object" || g.document === null) return null;
  const candidate = g.document as Partial<MiniDocument>;
  return typeof candidate.createElement === "function" ? (candidate as MiniDocument) : null;
}

function getNavigator(): MiniNavigator | null {
  const g = globalThis as unknown as { navigator?: unknown };
  if (typeof g.navigator !== "object" || g.navigator === null) return null;
  return g.navigator as MiniNavigator;
}

function getClipboardItem(): ClipboardItemConstructor | null {
  const g = globalThis as unknown as { ClipboardItem?: unknown };
  return typeof g.ClipboardItem === "function"
    ? (g.ClipboardItem as ClipboardItemConstructor)
    : null;
}

function hasFileConstructor(): boolean {
  const g = globalThis as unknown as { File?: unknown };
  return typeof g.File === "function";
}

function canSharePosterFile(): boolean {
  const nav = getNavigator();
  if (nav === null || typeof nav.share !== "function" || typeof nav.canShare !== "function") {
    return false;
  }
  if (!hasFileConstructor()) return false;
  try {
    const probe = new File([new Uint8Array([0])], "gomate-poster.png", { type: "image/png" });
    return (nav.canShare as (data: { files: File[] }) => boolean)({ files: [probe] }) === true;
  } catch {
    return false;
  }
}

function canCopyPosterImage(): boolean {
  const nav = getNavigator();
  return (
    getClipboardItem() !== null &&
    nav !== null &&
    nav.clipboard !== null &&
    nav.clipboard !== undefined &&
    typeof nav.clipboard.write === "function"
  );
}

function webCapabilities(): PosterExportCapabilities {
  return {
    save: getDocument() !== null,
    share: canSharePosterFile(),
    copy: canCopyPosterImage(),
  };
}

async function webSave(artifact: PosterArtifact): Promise<PosterActionResult> {
  const doc = getDocument();
  if (doc === null) return { ok: false, message: POSTER_COPY.saveFailed };
  let url: string | null = null;
  try {
    const blob = new Blob([artifact.bytes], { type: "image/png" });
    url = URL.createObjectURL(blob);
    const anchor = doc.createElement("a");
    anchor.href = url;
    anchor.download = artifact.fileName;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    doc.body?.appendChild(anchor);
    anchor.click();
    anchor.remove();
    const revoke = url;
    setTimeout(() => {
      URL.revokeObjectURL(revoke);
    }, 1000);
    return { ok: true, message: POSTER_COPY.downloaded };
  } catch {
    if (url !== null) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Best-effort cleanup only.
      }
    }
    return { ok: false, message: POSTER_COPY.saveFailed };
  }
}

async function webShare(artifact: PosterArtifact, text: string): Promise<PosterActionResult> {
  const nav = getNavigator();
  if (
    nav === null ||
    typeof nav.share !== "function" ||
    typeof nav.canShare !== "function" ||
    !hasFileConstructor()
  ) {
    return { ok: false, message: POSTER_COPY.shareFailed };
  }
  try {
    const file = new File([artifact.bytes], artifact.fileName, { type: "image/png" });
    const canShare = nav.canShare as (data: { files: File[] }) => boolean;
    if (!canShare({ files: [file] })) {
      return { ok: false, message: POSTER_COPY.shareFailed };
    }
    const share = nav.share as (data: { files: File[]; text: string }) => Promise<void>;
    await share({ files: [file], text });
    return { ok: true };
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === "AbortError") return { ok: true };
    return { ok: false, message: POSTER_COPY.shareFailed };
  }
}

async function webCopy(artifact: PosterArtifact): Promise<PosterActionResult> {
  const nav = getNavigator();
  const Item = getClipboardItem();
  if (
    Item === null ||
    nav?.clipboard === null ||
    nav?.clipboard === undefined ||
    typeof nav.clipboard.write !== "function"
  ) {
    return { ok: false, message: POSTER_COPY.copyFailed };
  }
  try {
    const blob = new Blob([artifact.bytes], { type: "image/png" });
    const item = new Item({ "image/png": blob });
    await (nav.clipboard.write as (items: unknown[]) => Promise<void>)([item]);
    return { ok: true };
  } catch {
    return { ok: false, message: POSTER_COPY.copyFailed };
  }
}

const webHost: PosterExportHost = {
  save: (artifact) => webSave(artifact),
  share: (artifact, text) => webShare(artifact, text),
  copy: (artifact) => webCopy(artifact),
};

let registeredHost: PosterExportHost | null = null;

/** Registers the native shell's export host; replaces any previous host. */
export function registerPosterExportHost(host: PosterExportHost): void {
  registeredHost = host;
}

function activeHost(hostOverride: PosterExportHost | null = null): PosterExportHost | null {
  if (hostOverride !== null) return hostOverride;
  if (registeredHost !== null) return registeredHost;
  if (getDocument() !== null) return webHost;
  return null;
}

/**
 * Export abilities for the current platform: a registered host's declared
 * `capabilities` as-is (all true when it declares none); otherwise the Web
 * built-in host probed live; all false without a host on non-Web runtimes.
 */
export function posterExportCapabilities(
  hostOverride: PosterExportHost | null = null,
): PosterExportCapabilities {
  if (hostOverride !== null) {
    return hostOverride.capabilities ?? { save: true, share: true, copy: true };
  }
  if (registeredHost !== null) {
    return registeredHost.capabilities ?? { save: true, share: true, copy: true };
  }
  if (getDocument() !== null) return webCapabilities();
  return { save: false, share: false, copy: false };
}

export async function posterSave(
  artifact: PosterArtifact,
  hostOverride: PosterExportHost | null = null,
): Promise<PosterActionResult> {
  if (!posterExportCapabilities(hostOverride).save)
    return { ok: false, message: POSTER_COPY.unavailable };
  const host = activeHost(hostOverride);
  if (host === null) return { ok: false, message: POSTER_COPY.unavailable };
  try {
    return await host.save(artifact);
  } catch {
    return { ok: false, message: POSTER_COPY.saveFailed };
  }
}

export async function posterShare(
  artifact: PosterArtifact,
  text: string,
  hostOverride: PosterExportHost | null = null,
): Promise<PosterActionResult> {
  if (!posterExportCapabilities(hostOverride).share)
    return { ok: false, message: POSTER_COPY.unavailable };
  const host = activeHost(hostOverride);
  if (host === null) return { ok: false, message: POSTER_COPY.unavailable };
  try {
    return await host.share(artifact, text);
  } catch {
    return { ok: false, message: POSTER_COPY.shareFailed };
  }
}

export async function posterCopy(
  artifact: PosterArtifact,
  hostOverride: PosterExportHost | null = null,
): Promise<PosterActionResult> {
  if (!posterExportCapabilities(hostOverride).copy)
    return { ok: false, message: POSTER_COPY.unavailable };
  const host = activeHost(hostOverride);
  if (host === null) return { ok: false, message: POSTER_COPY.unavailable };
  try {
    return await host.copy(artifact);
  } catch {
    return { ok: false, message: POSTER_COPY.copyFailed };
  }
}
