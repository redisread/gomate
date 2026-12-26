import type { LocalStoreHost } from "../local-store";
import type { PreferenceStorage } from "../core/preferences";
import type { PosterExportHost } from "../poster/poster-export";
import type { MapLauncherHost } from "../places/map-launcher";
import type { AppRuntime } from "./runtime";

export type PlatformOs = "web" | "ios" | "android" | "macos" | "windows";

/**
 * The single host boundary for the shared app. Adapters create this once and
 * pass it through GoMateApp so shared code does not discover mutable host
 * services through globals.
 */
export interface PlatformHost {
  os: PlatformOs;
  version: string;
  params: Record<string, unknown> | undefined;
  runtime: AppRuntime | null;
  localStore: LocalStoreHost | null;
  storage: PreferenceStorage | null;
  sessionStorage: PreferenceStorage | null;
  posterExport: PosterExportHost | null;
  mapLauncher: MapLauncherHost | null;
  lifecycle(): string;
  networkOnline(): boolean;
}

export interface PlatformHostInput extends Partial<PlatformHost> {
  os: PlatformOs;
}

export function createPlatformHost(input: PlatformHostInput): PlatformHost {
  return {
    os: input.os,
    version: input.version ?? "0.0",
    params: input.params,
    runtime: input.runtime ?? null,
    localStore: input.localStore ?? null,
    storage: input.storage ?? null,
    sessionStorage: input.sessionStorage ?? null,
    posterExport: input.posterExport ?? null,
    mapLauncher: input.mapLauncher ?? null,
    lifecycle: input.lifecycle ?? (() => "active"),
    networkOnline: input.networkOnline ?? (() => true),
  };
}
