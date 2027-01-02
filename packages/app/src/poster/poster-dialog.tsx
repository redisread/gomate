/**
 * Share poster preview dialog (task #63): shows the generated PNG with the
 * export actions the current platform supports (save / share / copy), plus
 * generation loading, an error with retry, and per-action status copy.
 *
 * Frozen surface (task #85, `docs/design/share-poster.md`): the dialog is the
 * fixed warm poster preview/export shell — it does not read the runtime theme,
 * dark mode or runtime appearance customization, and gets no platform/theme branches here.
 * Platform capability differences live in the `poster-export-*.ts` adapters;
 * new requirements need review before changing this frozen surface.
 */

import { Text, View } from "nsh";
import { Avatar, Dialog } from "nsh/base";
import { POSTER_COPY } from "../core/messages";
import {
  posterExportCapabilities,
  type PosterArtifact,
  type PosterExportHost,
} from "./poster-export";

export type PosterDialogState =
  | { kind: "loading" }
  | { kind: "ready"; artifact: PosterArtifact; title: string }
  | { kind: "error"; message: string };

export interface PosterDialogProps {
  state: PosterDialogState;
  status: string | null;
  onSave: () => void;
  onShare: () => void;
  onCopy: () => void;
  onRetry: () => void;
  onClose: () => void;
  posterExportHost?: PosterExportHost | null;
}

function isWebDocument(): boolean {
  const g = globalThis as unknown as { document?: unknown };
  return typeof g.document === "object" && g.document !== null;
}

/**
 * A 1080×1440 PNG is ~400 KB (~550 KB as base64), and NSH truncates very large
 * `data:` URIs in images — on the Web and on its native hosts (task #64) — so
 * the preview uses a Blob URL built from the same bytes whenever
 * `URL.createObjectURL` exists, falling back to the artifact's `dataUrl`
 * otherwise. URLs are cached per artifact and revoked when the dialog closes.
 */
const previewUrls = new WeakMap<PosterArtifact, string>();

export function previewSrcFor(artifact: PosterArtifact): string {
  const existing = previewUrls.get(artifact);
  if (existing !== undefined) return existing;
  const g = globalThis as unknown as {
    URL?: { createObjectURL?: (blob: Blob) => string };
  };
  if (typeof g.URL?.createObjectURL === "function") {
    try {
      const url = g.URL.createObjectURL(new Blob([artifact.bytes], { type: "image/png" }));
      previewUrls.set(artifact, url);
      return url;
    } catch {
      // Fall through to the data URL.
    }
  }
  return artifact.dataUrl;
}

export function releasePreviewSrc(artifact: PosterArtifact | null): void {
  if (artifact === null) return;
  const url = previewUrls.get(artifact);
  if (url === undefined) return;
  previewUrls.delete(artifact);
  const g = globalThis as unknown as { URL?: { revokeObjectURL?: (url: string) => void } };
  try {
    g.URL?.revokeObjectURL?.(url);
  } catch {
    // Best-effort cleanup only.
  }
}

export function PosterDialog(props: PosterDialogProps) {
  const caps = posterExportCapabilities(props.posterExportHost);
  const saveLabel = isWebDocument() ? POSTER_COPY.saveWeb : POSTER_COPY.saveNative;
  const close = () => {
    if (props.state.kind === "ready") releasePreviewSrc(props.state.artifact);
    props.onClose();
  };
  return (
    <Dialog
      testID="poster-dialog"
      open={true}
      role="dialog"
      accessibilityLabel={POSTER_COPY.dialogTitle}
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      class="mx-auto my-auto w-full max-w-[420px] gap-4 rounded-(--radius-panel) bg-card p-6 shadow-panel"
      backdropClass="bg-(--overlay)"
    >
      <Text
        testID="poster-title"
        role="header"
        accessibilityLevel={1}
        class="text-xl font-extrabold tracking-tight text-foreground"
      >
        {POSTER_COPY.dialogTitle}
      </Text>

      <If when={props.state.kind === "loading"}>
        <View class="items-center justify-center rounded-(--radius-field) bg-muted px-4 py-10">
          <Text testID="poster-loading" class="text-sm text-muted-foreground">
            {POSTER_COPY.loading}
          </Text>
        </View>
      </If>

      <If when={props.state.kind === "error"}>
        <View class="gap-3 rounded-(--radius-field) bg-muted p-4">
          <Text testID="poster-error" class="text-sm text-destructive">
            {props.state.kind === "error" ? props.state.message : ""}
          </Text>
          <View
            testID="poster-retry"
            role="button"
            onPress={props.onRetry}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">{POSTER_COPY.retry}</Text>
          </View>
        </View>
      </If>

      <If when={props.state.kind === "ready"}>
        <View class="items-center justify-center rounded-(--radius-field) bg-muted p-3">
          <Avatar
            testID="poster-preview"
            src={props.state.kind === "ready" ? previewSrcFor(props.state.artifact) : null}
            name={props.state.kind === "ready" ? props.state.title : POSTER_COPY.dialogTitle}
            accessibilityLabel={POSTER_COPY.dialogTitle}
            style={{ width: 260, height: 347, borderRadius: 12 }}
            imageStyle={{ width: "100%", height: "100%", borderRadius: 12 }}
            fallbackStyle={{ width: 260, height: 347 }}
            fallback={<View style={{ width: 260, height: 347, borderRadius: 12 }} />}
          />
        </View>
        <If when={props.status !== null}>
          <Text testID="poster-status" class="text-sm text-(--ink-2)">
            {props.status ?? ""}
          </Text>
        </If>
        <View class="gap-2">
          <If when={caps.save}>
            <View
              testID="poster-save"
              role="button"
              onPress={props.onSave}
              class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
            >
              <Text class="text-base font-bold text-primary-foreground">{saveLabel}</Text>
            </View>
          </If>
          <If when={caps.share}>
            <View
              testID="poster-share"
              role="button"
              onPress={props.onShare}
              class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
            >
              <Text class="text-base font-semibold text-(--ink-2)">{POSTER_COPY.share}</Text>
            </View>
          </If>
          <If when={caps.copy}>
            <View
              testID="poster-copy"
              role="button"
              onPress={props.onCopy}
              class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
            >
              <Text class="text-base font-semibold text-(--ink-2)">{POSTER_COPY.copy}</Text>
            </View>
          </If>
        </View>
      </If>

      <View
        testID="poster-close"
        role="button"
        onPress={close}
        class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
      >
        <Text class="text-base font-semibold text-(--ink-2)">{POSTER_COPY.close}</Text>
      </View>
    </Dialog>
  );
}
