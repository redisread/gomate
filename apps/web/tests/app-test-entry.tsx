import { host, lifecycle, mount, network, platform, signal } from "nsh";
import { GoMateApp } from "@gomate/app";
import { createMemoryLocalStoreHost, createWebLocalStoreHost } from "@gomate/app/local-store";
import { createPlatformHost, type PlatformOs } from "@gomate/app/platform";
import { registerPosterExportHost, type PosterExportHost } from "@gomate/app/poster";
import { resolvePreferenceStorage } from "@gomate/app/core";
import { parseRoute } from "@gomate/app/navigation";

const testOnline = signal(true);
host.on<boolean>("online", (value) => {
  testOnline.set(value !== false);
});

const USER = { id: "u-me", email: "linmo@example.com", name: "林默", nickname: "林默" };

function runtimeStub(params: Record<string, unknown> | undefined) {
  let user: typeof USER | null = params?.signedIn === false ? null : USER;
  return {
    apiBase: typeof params?.api_base === "string" ? params.api_base : "https://gomate.test",
    webBase: "https://gomate.test",
    accessToken: () => (user === null ? null : "test-access-token"),
    refreshAccessToken: async () => null,
    onUnauthorized: () => {
      user = null;
    },
    getSession: async () => user,
    signInWithPassword: async () => {
      user = USER;
    },
    signUpWithPassword: async () => {
      user = USER;
    },
    signOut: async () => {
      user = null;
    },
    sendVerificationEmail: async () => {},
  };
}

function registerPosterHost(hostMode: string) {
  if (hostMode === "saveOnly") {
    const unused = async () => ({ ok: false as const, message: "unused" });
    registerPosterExportHost({
      capabilities: { save: true, share: false, copy: false },
      save: async () => ({ ok: true, message: "已存到相册" }),
      share: unused,
      copy: unused,
    });
  } else if (hostMode === "allOk") {
    const hostImpl: PosterExportHost = {
      save: async () => ({ ok: true, message: "已存到相册" }),
      share: async () => ({ ok: true, message: "已分享海报" }),
      copy: async () => ({ ok: true }),
    };
    registerPosterExportHost(hostImpl);
  } else if (hostMode === "failCopy") {
    const unused = async () => ({ ok: false as const, message: "unused" });
    registerPosterExportHost({
      capabilities: { save: false, share: false, copy: true },
      save: unused,
      share: unused,
      copy: async () => ({ ok: false, message: "剪贴板没有权限" }),
    });
  }
}

function installFakeShare(shareMode: string) {
  const g = globalThis as unknown as { navigator?: Record<string, unknown> };
  const nav = g.navigator;
  try {
    if (shareMode === "missing") {
      if (nav !== undefined && nav !== null && "share" in nav) {
        Object.defineProperty(nav, "share", { value: undefined, configurable: true });
      }
      return;
    }
    const share = async (_data: unknown): Promise<void> => {
      if (shareMode === "fail") throw new Error("share rejected");
      if (shareMode === "abort") {
        const error = new Error("cancelled");
        error.name = "AbortError";
        throw error;
      }
    };
    if (nav !== undefined && nav !== null) {
      Object.defineProperty(nav, "share", { value: share, configurable: true });
    } else {
      Object.defineProperty(globalThis, "navigator", {
        value: { share },
        configurable: true,
        writable: true,
      });
    }
  } catch {
    // Leave the platform's navigator as it is.
  }
}

/** Test-only entry: the app with optional route, clocks, stores, runtime and share fakes. */
function testEntry() {
  const params = host.params as Record<string, unknown> | undefined;
  const start =
    typeof params?.start === "string"
      ? params.start
      : typeof params?.activity_id === "string"
        ? `/activities/${encodeURIComponent(params.activity_id)}`
        : "/";
  const advance = typeof params?.advance === "number" ? params.advance : 0;
  let reads = 0;
  const base = typeof params?.base === "number" ? params.base : Date.now();
  const fixedNow = typeof params?.now === "number" ? params.now : undefined;
  const now =
    advance > 0
      ? () => base + Math.min(reads++, advance)
      : fixedNow === undefined
        ? undefined
        : () => fixedNow;
  const store = params?.store;
  const localStore =
    store === "web"
      ? createWebLocalStoreHost()
      : store === "memory"
        ? createMemoryLocalStoreHost()
        : undefined;
  const posterHost = typeof params?.posterHost === "string" ? params.posterHost : "none";
  if (posterHost !== "none") registerPosterHost(posterHost);
  const fakeShare = typeof params?.fakeShare === "string" ? params.fakeShare : "none";
  if (fakeShare !== "none") installFakeShare(fakeShare);
  const platformOs = platform.os as PlatformOs;
  const platformHost = createPlatformHost({
    os: platformOs,
    version: "test",
    params,
    runtime: params?.nativeRuntime === true ? runtimeStub(params) : null,
    localStore: localStore ?? null,
    storage: resolvePreferenceStorage(),
    sessionStorage: resolvePreferenceStorage("session"),
    lifecycle: () => lifecycle(),
    networkOnline: params?.networkOverride === true ? () => testOnline() : () => network().online,
  });
  return (
    <GoMateApp initialRoute={parseRoute(start) ?? undefined} now={now} platform={platformHost} />
  );
}

mount(testEntry);
