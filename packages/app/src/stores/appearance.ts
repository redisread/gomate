import { colorScheme, computed, signal } from "nsh";
import {
  loadStoredAppearance,
  normalizeAppearance,
  persistCachedAppearance,
  readCachedAppearance,
  resolveAppearance,
  resolveColorScheme,
  sameAppearance,
  type AppearanceMode,
  type AppearancePreference,
} from "../appearance/appearance";
import type { PreferenceStorage } from "../core/preferences";
import type { StateSignal } from "../local/local-lifecycle";

export interface AppearanceStoreOptions {
  storage?: PreferenceStorage | null;
  session: StateSignal<{ id: string } | null>;
  errorText: (error: unknown) => string;
  patchMe: (input: { appearance: AppearancePreference }) => Promise<unknown>;
  getAppearance: (profile: unknown) => AppearancePreference | null;
  syncAppearance?: (
    userId: string,
    options: {
      currentUserId: () => string | null;
      getProfile: () => Promise<unknown>;
      getAppearance: (profile: unknown) => AppearancePreference | null;
    },
  ) => Promise<void>;
  getProfile?: () => Promise<unknown>;
}

export type AppearanceStore = ReturnType<typeof createAppearanceStore>;

export function createAppearanceStore(options: AppearanceStoreOptions) {
  const appearancePref = signal<AppearancePreference>(readCachedAppearance(options.storage));
  const appearanceSyncError = signal<string | null>(null);
  let appearancePatchSeq = 0;
  let localTouched = false;
  let accountSeen = false;

  void loadStoredAppearance().then((cached) => {
    if (cached === null || localTouched || accountSeen) return;
    if (!sameAppearance(appearancePref(), cached)) appearancePref.set(cached);
  });

  const appearanceResolved = computed(() => resolveAppearance({ preference: appearancePref() }), {
    equals: (previous, next) => previous.themeId === next.themeId && previous.mode === next.mode,
  });
  const effectiveScheme = (): "light" | "dark" =>
    resolveColorScheme(appearancePref().mode, colorScheme());

  function adoptServerAppearance(profile: unknown): void {
    const next = options.getAppearance(profile);
    if (next === null) return;
    accountSeen = true;
    if (!sameAppearance(appearancePref(), next)) appearancePref.set(next);
    persistCachedAppearance(next, options.storage);
  }

  function setModePreference(mode: AppearanceMode): void {
    const current = appearancePref();
    const next = normalizeAppearance({ mode });
    if (sameAppearance(current, next)) return;
    localTouched = true;
    appearancePref.set(next);
    persistCachedAppearance(next, options.storage);
    appearanceSyncError.set(null);
    const userId = options.session()?.id ?? null;
    if (userId === null) return;
    const seq = ++appearancePatchSeq;
    void options
      .patchMe({ appearance: next })
      .then((profile) => {
        if (seq !== appearancePatchSeq || options.session()?.id !== userId) return;
        const adopted = options.getAppearance(profile) ?? next;
        accountSeen = true;
        if (!sameAppearance(appearancePref(), adopted)) appearancePref.set(adopted);
        persistCachedAppearance(adopted, options.storage);
        appearanceSyncError.set(null);
      })
      .catch((error) => {
        if (seq === appearancePatchSeq && options.session()?.id === userId) {
          appearanceSyncError.set(options.errorText(error));
        }
      });
  }

  async function syncAccountAppearance(userId: string): Promise<void> {
    if (!options.syncAppearance || !options.getProfile) return;
    if (accountSeen || localTouched) return;
    await options.syncAppearance(userId, {
      currentUserId: () => options.session()?.id ?? null,
      getProfile: options.getProfile,
      getAppearance: options.getAppearance,
    });
  }

  return {
    appearancePref,
    appearanceSyncError,
    appearanceResolved,
    effectiveScheme,
    adoptServerAppearance,
    syncAccountAppearance,
    setModePreference,
  };
}
