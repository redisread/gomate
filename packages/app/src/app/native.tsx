/**
 * Native shell shared by the desktop and mobile hosts (contract §8):
 * in-app email + password sign-in/sign-up against the public API
 * (`/v1/auth/native/sign-in|sign-up`), opaque access token kept in memory
 * only, refresh token in the OS keychain via the self-built `gomate-native`
 * nshm (`SecureStore`), refresh rotation on start, and logout that revokes
 * before deleting the keychain entry. Refresh and revoke still use
 * `/v1/auth/oauth2/token` and `/v1/auth/oauth2/revoke`.
 *
 * Signed in and signed out both render the shared `GoMateApp`: signed out it
 * shows the guest home, and every sign-in entry opens the in-app login page.
 * The runtime it passes wires the public API origin + bearer token, 401
 * refresh-and-retry, the session (`GET /v1/me`), sign-out and the native
 * verification-email endpoint.
 */

import { host, lifecycle, network, platform, safeArea, signal, Storage, Text, View } from "nsh";
import { ApiError, apiRequest } from "@gomate/api-client";
import { GoMateApp } from "../App";
import { getMe, sendVerificationEmailNative } from "./api";
import {
  createNativeLocalStoreHost,
  type LocalDbModule,
  type LocalStoreHost,
} from "../local-store";
import type { AppRuntime, SessionUser } from "./runtime";
import { createPlatformHost, type PlatformOs } from "./platform";
import type { PosterExportHost } from "../poster/poster-export";
import type { MapLauncherHost } from "../places/map-launcher";
import type { PreferenceStorage } from "../core/preferences";
import { BrandMark } from "../appearance/warm-ui";
import {
  NATIVE_CLIENT_ID,
  NativeAuthError,
  parseCredentialTokenSet,
  parseTokenSet,
  refreshTokenKey,
  resolveNativeConfig,
  type NativeConfig,
  type NativeSecureStore,
} from "./native-auth";

export { createNativePosterExportHost } from "../poster/poster-export-native";

interface FormResult {
  status: number;
  ok: boolean;
  data: unknown;
}

async function postForm(url: string, fields: Record<string, string>): Promise<FormResult> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields).toString(),
  });
  const text = await response.text();
  let data: unknown = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { status: response.status, ok: response.ok, data };
}

export interface GoMateNativeProps {
  secureStore: NativeSecureStore;
  /** Overrides the origins resolved from `host.params` and production defaults. */
  config?: Partial<NativeConfig>;
  /** The SQLite `LocalDb` native module used for the per-user local cache. */
  localDb?: LocalDbModule;
  /** `process.dataDir`; the cache database lives under `${dataDir}/gomate-local`. */
  dataDir?: string | null;
  /** Explicit poster export host supplied by the native shell. */
  posterExport?: PosterExportHost | null;
  /** Native map launcher supplied by mobile hosts. */
  mapLauncher?: MapLauncherHost | null;
}

export function GoMateNativeApp(props: GoMateNativeProps) {
  const secureStore = props.secureStore;
  const params = host.params as Record<string, unknown> | undefined;
  const fromHost = resolveNativeConfig(params);
  const config: NativeConfig = {
    authBase: props.config?.authBase ?? fromHost.authBase,
    apiBase: props.config?.apiBase ?? fromHost.apiBase,
  };

  const tokenKey = refreshTokenKey(config);
  const localStore: LocalStoreHost | null =
    props.localDb !== undefined && typeof props.dataDir === "string" && props.dataDir.length > 0
      ? createNativeLocalStoreHost(props.localDb, props.dataDir)
      : null;

  const phase = signal<"checking" | "signedOut" | "signedIn">("checking");
  const busy = signal(false);
  const error = signal<string | null>(null);

  // Access token: memory only. Refresh token: only in the OS keychain.
  let accessToken: string | null = null;

  // Device storage: preloaded from nsh `Storage` before the first render of
  // GoMateApp, then exposed as synchronous `localStorage`/`sessionStorage`
  // with write-through (`gm:city-id`, `gm:guest-recent-places`).
  const storageCache = new Map<string, string>();
  const preferenceStorage: PreferenceStorage = {
    getItem: (key) => storageCache.get(String(key)) ?? null,
    setItem: (key, value) => {
      const name = String(key);
      const text = String(value);
      storageCache.set(name, text);
      void Storage.setItem(name, text).catch(() => undefined);
    },
    removeItem: (key) => {
      const name = String(key);
      storageCache.delete(name);
      void Storage.removeItem(name).catch(() => undefined);
    },
  };

  async function loadStorage(): Promise<void> {
    try {
      const keys = await Storage.keys();
      for (const key of keys) {
        const value = await Storage.getItem(key);
        if (value !== null) storageCache.set(key, value);
      }
    } catch {
      // Storage unavailable: the cache starts empty and writes are best effort.
    }
  }

  async function revokeToken(token: string, hint: "refresh_token" | "access_token"): Promise<void> {
    try {
      await postForm(`${config.authBase}/v1/auth/oauth2/revoke`, {
        token,
        token_type_hint: hint,
        client_id: NATIVE_CLIENT_ID,
      });
    } catch {
      // Best effort: the caller still clears local credentials.
    }
  }

  async function rotateRefreshToken(refreshToken: string): Promise<string> {
    const result = await postForm(`${config.authBase}/v1/auth/oauth2/token`, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: NATIVE_CLIENT_ID,
    });
    const next = parseTokenSet(result.data, result.status);
    // Rotation invalidates the old refresh token immediately
    // (`refreshTokenReuseInterval: 0`): persist the new one before using it.
    try {
      await secureStore.set(tokenKey, next.refreshToken);
    } catch {
      try {
        await secureStore.delete(tokenKey);
      } catch {
        // Best effort: the rotated value is already unusable.
      }
      throw new NativeAuthError("keychain_write_failed", 0);
    }
    accessToken = next.accessToken;
    return next.accessToken;
  }

  async function storedRefreshToken(): Promise<string | null> {
    try {
      return await secureStore.get(tokenKey);
    } catch {
      return null;
    }
  }

  // Concurrent 401s share one rotation: the old refresh token dies with the
  // first rotation, so a second parallel request would otherwise fail.
  let refreshing: Promise<string | null> | null = null;

  function refreshAccessToken(): Promise<string | null> {
    if (refreshing !== null) return refreshing;
    const run = (async (): Promise<string | null> => {
      const stored = await storedRefreshToken();
      if (!stored) return null;
      try {
        return await rotateRefreshToken(stored);
      } catch (err) {
        if (err instanceof NativeAuthError && err.code === "invalid_grant") {
          try {
            await secureStore.delete(tokenKey);
          } catch {
            // Already unusable.
          }
        }
        return null;
      }
    })();
    refreshing = run;
    void run.finally(() => {
      if (refreshing === run) refreshing = null;
    });
    return run;
  }

  async function loadNativeSession(): Promise<SessionUser | null> {
    // Signed out: no request, the guest home renders without an error banner.
    if (accessToken === null) return null;
    try {
      const me = await getMe();
      if (!me || typeof me.user_id !== "string" || me.user_id.length === 0) return null;
      return {
        id: me.user_id,
        email: me.email ?? null,
        name: me.name ?? null,
        nickname: me.nickname ?? null,
        image: me.avatar_url ?? null,
      };
    } catch {
      return null;
    }
  }

  async function restore(): Promise<void> {
    await loadStorage();
    const stored = await storedRefreshToken();
    if (!stored) {
      phase.set("signedOut");
      return;
    }
    try {
      await rotateRefreshToken(stored);
      phase.set("signedIn");
    } catch (err) {
      accessToken = null;
      if (err instanceof NativeAuthError) {
        if (err.code === "invalid_grant") {
          try {
            await secureStore.delete(tokenKey);
          } catch {
            // Already unusable.
          }
        }
        error.set("登录已失效，请重新登录");
      } else {
        error.set("网络异常，请稍后重试");
      }
      phase.set("signedOut");
    }
  }

  async function authenticate(
    path: "/v1/auth/native/sign-in" | "/v1/auth/native/sign-up",
    emailValue: string,
    passwordValue: string,
  ): Promise<void> {
    // Clear a stale session banner; a failed attempt changes no login state
    // and the login page maps the thrown error's code to its own copy.
    error.set(null);
    const { data, status } = await apiRequest<unknown>(path, {
      origin: config.apiBase,
      method: "POST",
      body: { email: emailValue, password: passwordValue },
    });
    const tokens = parseCredentialTokenSet(data, status);
    try {
      await secureStore.set(tokenKey, tokens.refreshToken);
    } catch {
      // The refresh token could not be stored securely: never leave it
      // usable, revoke it with the server before giving up.
      await revokeToken(tokens.refreshToken, "refresh_token");
      throw new ApiError(0, "keychain_write_failed", null);
    }
    accessToken = tokens.accessToken;
    phase.set("signedIn");
  }

  async function signInWithPassword(emailValue: string, passwordValue: string): Promise<void> {
    await authenticate("/v1/auth/native/sign-in", emailValue, passwordValue);
  }

  async function signUpWithPassword(emailValue: string, passwordValue: string): Promise<void> {
    await authenticate("/v1/auth/native/sign-up", emailValue, passwordValue);
  }

  async function signOut(): Promise<void> {
    if (busy()) return;
    busy.set(true);
    error.set(null);
    try {
      const stored = await storedRefreshToken();
      // Revoke before deleting the keychain entry (contract §8).
      if (stored) await revokeToken(stored, "refresh_token");
      if (accessToken) await revokeToken(accessToken, "access_token");
    } finally {
      try {
        await secureStore.delete(tokenKey);
      } catch {
        // Best effort; nothing else can be done from here.
      }
      accessToken = null;
      phase.set("signedOut");
      busy.set(false);
    }
  }

  const expiredListeners = new Set<() => void>();

  function onUnauthorized(): void {
    if (busy() || phase() !== "signedIn") return;
    accessToken = null;
    error.set("登录已失效，请重新登录");
    phase.set("signedOut");
    for (const listener of [...expiredListeners]) {
      try {
        listener();
      } catch {
        // A listener failure must not keep the other listeners from resetting.
      }
    }
  }

  const runtime: AppRuntime = {
    apiBase: config.apiBase,
    webBase: config.authBase,
    accessToken: () => accessToken,
    refreshAccessToken: () => refreshAccessToken(),
    onUnauthorized: () => {
      onUnauthorized();
    },
    onSessionExpired: (listener: () => void) => {
      expiredListeners.add(listener);
      return () => {
        expiredListeners.delete(listener);
      };
    },
    getSession: () => loadNativeSession(),
    signInWithPassword: (emailValue, passwordValue) =>
      signInWithPassword(emailValue, passwordValue),
    signUpWithPassword: (emailValue, passwordValue) =>
      signUpWithPassword(emailValue, passwordValue),
    signOut: () => signOut(),
    sendVerificationEmail: () => sendVerificationEmailNative(),
  };
  const platformHost = createPlatformHost({
    os: platform.os as PlatformOs,
    version: platform.version,
    params,
    runtime,
    localStore,
    storage: preferenceStorage,
    sessionStorage: preferenceStorage,
    posterExport: props.posterExport ?? null,
    mapLauncher: props.mapLauncher ?? null,
    lifecycle: () => lifecycle(),
    networkOnline: () => network().online,
  });

  void restore();

  return (
    <View
      class="flex-1 bg-background"
      style={{
        paddingTop: safeArea().top,
        paddingBottom: safeArea().bottom,
        paddingLeft: safeArea().left,
        paddingRight: safeArea().right,
      }}
    >
      <If when={error() !== null}>
        <View class="w-full items-center gap-1 px-4 pt-3">
          <Text testID="native-error" class="text-base text-destructive">
            {error() ?? ""}
          </Text>
        </View>
      </If>

      <If when={phase() === "checking"}>
        <View class="w-full max-w-[420px] self-center flex-1 gap-4 p-5">
          <View class="gap-4 rounded-(--radius-panel) border border-border bg-card p-6 shadow-card">
            <View class="flex-row items-center gap-2">
              <BrandMark size={28} />
              <Text class="text-base font-extrabold tracking-tight text-foreground">GoMate</Text>
            </View>
            <Text testID="native-checking" class="text-base text-muted-foreground">
              正在恢复登录状态…
            </Text>
          </View>
        </View>
      </If>

      {/* One instance across signed-in and signed-out: logout clears the
          session in place and a refresh failure resets it via onSessionExpired. */}
      <If when={phase() === "signedOut" || phase() === "signedIn"}>
        <GoMateApp platform={platformHost} />
      </If>
    </View>
  );
}
