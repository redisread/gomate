/**
 * GoMate shared UI — navigation shell, discovery, places, activities,
 * authentication, messaging, profile and platform-specific flows.
 */

import {
  Clipboard,
  computed,
  createAnimatedValue,
  Easing,
  host,
  lifecycle,
  network,
  platform,
  reduceMotion,
  signal,
  untracked,
  UrlScheme,
  windowSize,
} from "nsh";
import { ApiError } from "@gomate/api-client";
import { getActivity, getMe, listLocations, patchActivity, patchMe, publishActivity } from "./api";
import { cityDisplayName } from "../core/format";
import { EDIT_COPY, errorMessage } from "../core/messages";
import { renderAppViewFromController } from "./app-view";
import {
  normalizeAppearance,
  persistCachedAppearance,
  sameAppearance,
  type AppearancePreference,
} from "../appearance/appearance";
import { setAppRuntime, type AppRuntime } from "./runtime";
import { installAppLifecycle } from "./app-lifecycle";
import { createAppAccountCoordinator } from "./app-account-coordinator";
import { createAppRoutingCoordinator, normalizeLoginDestination } from "./app-routing";
import { createAppContentCoordinator } from "./app-content-coordinator";
import { createPlatformHost, type PlatformHost, type PlatformOs } from "./platform";
import { type LocalStoreHost } from "../local-store";
import {
  createActivityFormStore,
  createAppearanceStore,
  createAuthStore,
  createCatalogStore,
  createConfirmStore,
  createDiscoverStore,
  createMeStore,
  createMessagingStore,
  createNavigationStore,
  createPlacesStore,
  createSharingStore,
  createTripsStore,
} from "../stores";

export { PlaceCover, UserAvatar } from "../appearance/warm-ui";
import {
  clearUserPreferences,
  getPreference,
  PREFERENCE_KEYS,
  setPreference,
  type PreferenceStorage,
} from "../core/preferences";
import {
  DEFAULT_ROUTE,
  parseRoute,
  routeToPath,
  type Route,
  type RouteInput,
} from "../navigation/routes";
import type { ActivityDetail, Me } from "../core/types";

const WIDE_BREAKPOINT = 900;
const PAGE_LIMIT = 20;
/** Debounce before a typed place search is sent (#65). */
const CITY_PREF_KEY = PREFERENCE_KEYS.cityId;

function readCityPreference(storage: PreferenceStorage | null | undefined): string | null {
  return getPreference(CITY_PREF_KEY, { storage });
}

function meAppearance(profile: Me): AppearancePreference | null {
  const raw = profile.appearance as unknown;
  if (raw === undefined || raw === null) return null;
  return normalizeAppearance(raw);
}

function writeCityPreference(cityId: string, storage: PreferenceStorage | null | undefined): void {
  setPreference(CITY_PREF_KEY, cityId, { storage });
}

function initialRoute(): Route {
  const fromAddress = parseRoute(UrlScheme.url());
  if (fromAddress) return fromAddress;
  const params = host.params as Record<string, unknown> | undefined;
  const activityId = params?.["activity_id"];
  if (typeof activityId === "string" && activityId.length > 0) {
    return { name: "activity", id: activityId };
  }
  return DEFAULT_ROUTE;
}

function errorText(error: unknown): string {
  return error instanceof ApiError ? errorMessage(error.code) : "网络异常，请稍后重试";
}

function writeAddress(path: string, history: "push" | "replace"): void {
  try {
    UrlScheme.setUrl(path, { history });
  } catch {
    // Some hosts have no address bar. The route remains authoritative.
  }
}

/** Identity pages that only exist on the Web site; native hosts never render them. */
function isWebOnlyIdentityRoute(route: Route): boolean {
  return route.name === "verify_email" || route.name === "reset_password";
}

/** Identity routes: Web-only pages plus `/login` (rendered in-app on native). */
function isIdentityRoute(route: Route): boolean {
  return route.name === "login" || isWebOnlyIdentityRoute(route);
}

export interface GoMateAppOptions {
  initialRoute?: Route;
  platform?: PlatformHost;
  /** Deprecated compatibility inputs. Prefer the explicit PlatformHost. */
  runtime?: AppRuntime;
  now?: () => number;
  localStore?: LocalStoreHost | null;
  networkOnline?: () => boolean;
}

export function GoMateAppController(props: GoMateAppOptions = {}) {
  const platformHost =
    props.platform ??
    createPlatformHost({
      os: platform.os as PlatformOs,
      version: platform.version,
      params: host.params as Record<string, unknown> | undefined,
      runtime: props.runtime ?? null,
      localStore: props.localStore ?? null,
      lifecycle: () => lifecycle(),
      networkOnline: props.networkOnline ?? (() => network().online),
    });
  const runtime = platformHost.runtime;
  const localStoreHost = platformHost.localStore;
  const networkOnline = platformHost.networkOnline;
  setAppRuntime(runtime);
  const initial = props.initialRoute ?? initialRoute();
  // Native hosts render `/login` in place with the email + password form; the
  // Web-only identity pages (email verification and password reset) are never
  // shown natively and fall back home.
  const start = runtime !== null && isWebOnlyIdentityRoute(initial) ? DEFAULT_ROUTE : initial;
  const narrow = computed(() => windowSize().width < WIDE_BREAKPOINT);
  // Narrow mobile gestures (#50): the follow offset of the swipe surface.
  const dragX = createAnimatedValue(0);
  const clockNow = props.now ?? (() => Date.now());

  // Session and shell data are owned by the session/catalog domain stores.
  // The authentication Store owns the session signals used by the shell and
  // all private domains. It is initialized below after navigation is available.
  // Cities/tags hydrate synchronously from the local SWR cache so the first
  // frame can render offline; a background refresh runs once per page entry.
  const catalogStore = createCatalogStore({
    now: clockNow,
    storage: platformHost.storage,
  });
  const { cities, citiesLoaded } = catalogStore;
  const catalog = catalogStore.cache;

  // Discover (D01/D01W).
  const discoverStore = createDiscoverStore();
  const { selectedActivityId, tagSheetOpen, typePulse } = discoverStore;

  function pulseTypeChip(): void {
    if (reduceMotion()) return;
    void typePulse.stop();
    typePulse.set(1.07);
    void typePulse.timing(1, { duration: 160, easing: Easing.out(Easing.cubic) });
  }

  // Activity detail (A02/A03, and the wide discover detail pane) is owned by discover.
  const { detail, busy, actionError, notice } = discoverStore;
  const memberTipId = signal<string | null>(null);
  const activityCache: Record<string, ActivityDetail> = {};
  let accountCoordinator: ReturnType<typeof createAppAccountCoordinator> | null = null;

  // Places (P01/P02) and the guest home state live in one places domain store.
  const placesStore = createPlacesStore(start.name === "places" ? start.q : "");
  const {
    searchInput: placesSearchInput,
    searchFocused: placesSearchFocused,
    tagSheetOpen: placesTagSheetOpen,
    selectedPlaceId,
    detail: placeDetail,
  } = placesStore;

  let routingCoordinator: ReturnType<typeof createAppRoutingCoordinator> | null = null;
  const navigationStore = createNavigationStore({
    initialRoute: start,
    getBackContext: () => ({
      activityId: selectedActivityId(),
      placeId: selectedPlaceId(),
    }),
    canNavigate: (next) => runtime === null || !isWebOnlyIdentityRoute(next),
    writeUrl: writeAddress,
    onNavigate: (next, previous) => routingCoordinator?.applyRouteTransition(next, previous),
  });
  const { route, shareOpen, shareError, placeShareOpen, placeShareError, posterOpen } =
    navigationStore;

  const sharingStore = createSharingStore({
    navigation: navigationStore,
    activity: detail,
    place: placeDetail,
    cityName: () => cityName(),
    clipboardWriteText: async (value) =>
      (await Clipboard.writeText(value)) === "failed" ? "failed" : "ok",
    systemShare:
      typeof (globalThis as { navigator?: { share?: unknown } }).navigator?.share === "function"
        ? (input) =>
            (
              globalThis as unknown as {
                navigator: { share: (value: { title: string; url: string }) => Promise<void> };
              }
            ).navigator.share(input)
        : undefined,
    posterExportHost: platformHost.posterExport,
    onNotice: (message) => notice.set(message),
  });
  const { closePoster } = sharingStore;

  const authStore = createAuthStore({
    runtime,
    route,
    navigate,
    loginDestination: normalizeLoginDestination,
    initialMode: start.name === "login" ? start.mode : "sign-in",
    activityCache,
    fetchActivity: getActivity,
    errorText,
  });
  const { session, sessionReady, loadSession } = authStore;

  // A narrow native desktop window keeps the original landing page.
  const activityFormStore = createActivityFormStore({
    ensureCities: () => catalog.ensureCities(),
    listLocations,
    getActivity,
    publishActivity,
    patchActivity,
    cityName,
    errorText,
    errorCode: (error) => (error instanceof ApiError ? error.code : null),
    loadSession,
    hasSession: () => session() !== null,
    ensureTags: () => catalog.ensureTags(),
    onActivity: (activity) => {
      activityCache[activity.id] = activity;
    },
    onUnauthenticated: (nextPath) => {
      session.set(null);
      navigate({ name: "login", next: nextPath, mode: "sign-in" });
    },
    onEditSaved: (activity) => {
      navigate({ name: "activity", id: activity.id });
      notice.set(EDIT_COPY.updated);
    },
    now: clockNow,
  });
  const { locationDialogOpen } = activityFormStore;

  // A narrow native desktop window keeps the original landing page.
  const mobileGuest = () =>
    session() === null &&
    narrow() &&
    (platform.os === "web" || platform.os === "ios" || platform.os === "android");

  const desktopPlaces = () =>
    runtime === null && platform.os === "web" && !narrow() && session() !== null;
  // Search input and tag sheet state are owned by the places store.

  // Trips (J01–J04) own their list state, filters, and request ordering.
  const tripsStore = createTripsStore();
  // Me / profile (S06/S07, contract §1) owns profile drafts and verification.
  const meStore = createMeStore(readCityPreference(platformHost.storage ?? undefined));
  const { cityId: preferredCityId } = meStore;

  const appearanceStore = createAppearanceStore({
    storage: platformHost.storage ?? undefined,
    now: clockNow,
    session,
    errorText,
    patchMe,
    getAppearance: (profile) => meAppearance(profile as Me),
    getProfile: getMe,
    syncAppearance: async (userId, options) => {
      await meStore.syncAppearance({
        userId,
        currentUserId: options.currentUserId,
        getProfile: options.getProfile as () => Promise<Me>,
        getAppearance: (profile) => options.getAppearance(profile),
        currentAppearance: appearanceStore.appearancePref,
        isSameAppearance: (current, next) =>
          sameAppearance(current as AppearancePreference, next as AppearancePreference),
        applyAppearance: (next) => {
          const appearance = next as AppearancePreference;
          appearanceStore.appearancePref.set(appearance);
        },
        persistAppearance: (next) =>
          persistCachedAppearance(next as AppearancePreference, platformHost.storage ?? undefined),
      });
    },
  });
  const messagingStore = createMessagingStore({
    session,
    route,
    navigate,
    errorText,
    localStoreHost,
    networkOnline,
    now: clockNow,
    untracked: (fn) => untracked(fn),
  });
  const { announcementEditorOpen, withdrawDialogOpen, localClientForSession } = messagingStore;

  tripsStore.configure({
    getClient: localClientForSession,
    pageLimit: PAGE_LIMIT,
    isCurrent: () => route().name === "trips",
    onUnauthenticated: () => {
      session.set(null);
      meStore.clearProfile();
      tripsStore.reset();
    },
  });

  const confirmStore = createConfirmStore({
    isBusy: () => busy(),
    profileTextDirty: () => meStore.profileTextDirty(),
    profileAvatarDirty: () => meStore.profileAvatarDirty(),
    actions: {
      leave: () => discoverStore.leaveCurrent(),
      confirm: () => discoverStore.confirmCurrent(),
      cancel: () => discoverStore.cancelCurrent(),
      removeMember: (userId, nickname) => discoverStore.removeCurrentMember(userId, nickname),
      signOut: () => accountCoordinator?.signOut() ?? Promise.resolve(),
      discardProfile: () => {
        accountCoordinator?.discardProfileEdit();
      },
    },
  });
  const { dialog: confirmDialog } = confirmStore;
  const account = createAppAccountCoordinator({
    me: meStore,
    appearance: appearanceStore,
    confirm: confirmStore,
    discover: discoverStore,
    messaging: messagingStore,
    trips: tripsStore,
    session,
    runtime,
    storage: platformHost.storage,
    route,
    navigate,
    clearPreferences: () => clearUserPreferences({ storage: platformHost.storage ?? undefined }),
    errorText,
  });
  accountCoordinator = account;
  const { applyMe } = account;

  // ---- Shell data -------------------------------------------------------

  function currentCityId(): string | null {
    const cur = route();
    if (isGuestHome()) {
      const routeCity = cur.name === "discover" ? cur.cityId : null;
      if (routeCity !== null && cities().some((city) => city.id === routeCity)) return routeCity;
      return cities()[0]?.id ?? routeCity;
    }
    if (cur.name === "discover" || cur.name === "places") {
      if (cur.cityId !== null) return cur.cityId;
    }
    const preferred = preferredCityId();
    if (preferred !== null) return preferred;
    return cities()[0]?.id ?? null;
  }

  function cityName(): string {
    const list = cities();
    const id = currentCityId();
    const found = list.find((city) => city.id === id);
    return cityDisplayName(found?.name ?? list[0]?.name ?? "深圳");
  }

  function accountNickname(): string {
    const user = session();
    if (!user) return "";
    const nickname = (user.nickname ?? "").trim();
    if (nickname.length > 0) return nickname;
    const name = (user.name ?? "").trim();
    if (name.length > 0) return name;
    const emailValue = user.email ?? "";
    const local = emailValue.split("@")[0] ?? "";
    return local.length > 0 ? local : "我";
  }

  function accountInitial(): string {
    const name = accountNickname();
    return name.length > 0 ? name.slice(0, 1) : "我";
  }

  const isGuestHome = () =>
    route().name === "discover" && sessionReady() && session() === null && !mobileGuest();

  const content = createAppContentCoordinator({
    route,
    sessionReady,
    narrow,
    isGuestHome,
    publicPathForLogin: () => routingCoordinator?.publicPathForLogin() ?? "/",
    currentCityId,
    cities,
    citiesLoaded,
    preferredCityId,
    catalog,
    discover: discoverStore,
    places: placesStore,
    messaging: messagingStore,
    confirm: confirmStore,
    navigation: {
      selectedActivityId,
      selectedPlaceId,
      shareOpen,
      shareError,
      placeShareOpen,
      placeShareError,
    },
    activityCache,
    memberTipId,
    detailNotice: notice,
    actionError,
    desktopPlaces,
    pulseType: pulseTypeChip,
    navigate,
    writeAddress,
    errorText,
    isUnauthenticated: (error) => error instanceof ApiError && error.code === "unauthenticated",
    storage: platformHost.storage,
    sessionStorage: platformHost.sessionStorage,
    writeCityPreference: (cityId) => writeCityPreference(cityId, platformHost.storage ?? undefined),
    closePoster,
  });
  const {
    cityDialogOpen,
    loadPlace,
    resetPlaceDetail,
    selectPlace,
    reconcilePlaceSelection,
    selectActivity,
    loadActivity,
  } = content;

  function navigate(
    input: RouteInput,
    updateAddress = true,
    options: { history?: "push" | "replace"; recordBack?: boolean } = {},
  ): void {
    navigationStore.navigate(input, updateAddress, options);
  }

  const routing = createAppRoutingCoordinator({
    route,
    navigation: navigationStore,
    runtime,
    platform: platform.os as PlatformOs,
    narrow,
    mobileGuest,
    session,
    currentCityId,
    isGuestHome,
    placesDesktop: desktopPlaces,
    placesSearchPending: placesStore.hasPendingSearch,
    placesSearchInput,
    trips: tripsStore,
    catalog: catalogStore,
    activityForm: activityFormStore,
    discover: discoverStore,
    places: placesStore,
    messaging: messagingStore,
    auth: authStore,
    me: meStore,
    confirm: confirmStore,
    account: {
      resetProfileDraft: account.resetProfileDraft,
      resetEmailVerification: account.resetEmailVerification,
    },
    cityDialogOpen,
    loadActivity,
    loadPlace,
    resetPlaceDetail,
    reconcilePlaceSelection,
    dragX,
    onPlaceSelection: selectPlace,
    onActivitySelection: selectActivity,
    overlayOpen: () =>
      cityDialogOpen() ||
      locationDialogOpen() ||
      tagSheetOpen() ||
      placesTagSheetOpen() ||
      placesSearchFocused() ||
      confirmDialog() !== null ||
      shareOpen() ||
      placeShareOpen() ||
      posterOpen() ||
      announcementEditorOpen() ||
      withdrawDialogOpen() ||
      meStore.editing(),
  });
  routingCoordinator = routing;
  async function refreshNativeProfile(): Promise<void> {
    if (runtime === null || session() === null) return;
    try {
      const user = await runtime.getSession();
      if (user === null || session() === null) return;
      session.set(user);
      if (route().name !== "me") return;
      const profile = await getMe();
      if (route().name === "me" && session()?.id === user.id) applyMe(profile);
    } catch {
      // Keep the current state. A 401 already reset it through the runtime callback.
    }
  }

  installAppLifecycle({
    runtime,
    route,
    session,
    sessionReady,
    isIdentityRoute,
    isGuestHome,
    mobileGuest,
    networkOnline,
    clockNow,
    lifecycle: platformHost.lifecycle,
    catalog: catalogStore,
    discover: discoverStore,
    trips: tripsStore,
    me: meStore,
    appearance: appearanceStore,
    messaging: messagingStore,
    navigation: navigationStore,
    guest: {
      loadPlaces: content.loadGuestPlaces,
      loadActivities: content.loadGuestActivities,
    },
    start,
    parseRoute,
    routeToPath,
    placesLayout: desktopPlaces,
    actions: {
      navigate: (input: RouteInput, updateAddress?: boolean) => navigate(input, updateAddress),
      enterRoute: routing.enterRoute,
      refreshNativeProfile,
      closePoster,
      loadSession,
      reconcilePlaceSelection,
    },
  });

  return renderAppViewFromController({
    route,
    sessionReady,
    isIdentityRoute,
    isGuestHome,
    narrow,
    mobileGuest,
    session,
    cityName,
    currentCityId,
    now: clockNow,
    accountNickname,
    accountInitial,
    activityCache,
    networkOnline,
    dragX,
    auth: authStore,
    routing,
    catalog: catalogStore,
    appearance: { store: appearanceStore, typePulse },
    discover: { store: discoverStore, memberTipId },
    places: { store: placesStore, desktop: desktopPlaces },
    activityForm: activityFormStore,
    me: meStore,
    meEditing: meStore.editing,
    account,
    messaging: messagingStore,
    confirm: confirmStore,
    navigationStore,
    sharing: sharingStore,
    posterExportHost: platformHost.posterExport,
    mapLauncherHost: platformHost.mapLauncher,
    trips: tripsStore,
    content,
  });
}
