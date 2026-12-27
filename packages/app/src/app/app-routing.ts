import { createNarrowGestureController } from "../navigation/narrow-gesture-controller";
import type { AppRuntime } from "./runtime";
import type { PlatformOs } from "./platform";
import type { Route, RouteInput } from "../navigation/routes";
import { DEFAULT_ROUTE, normalizeRoute, parseRoute, routeToPath } from "../navigation/routes";
import type { TabKey } from "../navigation/tabs";
import type { Accessor, SignalBox } from "../screens/access";
import type {
  ActivityFormStore,
  AuthStore,
  CatalogStore,
  ConfirmStore,
  DiscoverStore,
  MeStore,
  MessagingStore,
  NavigationStore,
  PlacesStore,
  TripsStore,
} from "../stores";

export function normalizeLoginDestination(nextPath: string): Route {
  const target = parseRoute(nextPath);
  if (
    target === null ||
    target.name === "login" ||
    target.name === "verify_email" ||
    target.name === "reset_password"
  ) {
    return DEFAULT_ROUTE;
  }
  return target;
}

export interface AppRoutingOptions {
  route: SignalBox<Route>;
  navigation: NavigationStore;
  runtime: AppRuntime | null;
  platform: PlatformOs;
  narrow: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  session: Accessor<{ id: string } | null>;
  currentCityId: () => string | null;
  isGuestHome: Accessor<boolean>;
  placesDesktop: Accessor<boolean>;
  placesSearchPending: () => boolean;
  placesSearchInput: Accessor<string>;
  trips: TripsStore;
  dragX: Parameters<typeof createNarrowGestureController>[0]["dragX"];
  catalog: CatalogStore;
  activityForm: ActivityFormStore;
  discover: DiscoverStore;
  places: PlacesStore;
  messaging: MessagingStore;
  auth: AuthStore;
  me: MeStore;
  confirm: ConfirmStore;
  account: {
    resetProfileDraft: () => void;
    resetEmailVerification: () => void;
  };
  cityDialogOpen: SignalBox<boolean>;
  loadActivity: (id: string) => Promise<void>;
  loadPlace: (id: string) => Promise<void>;
  resetPlaceDetail: () => void;
  reconcilePlaceSelection: () => void;
  onPlaceSelection: (id: string) => void;
  onActivitySelection: (id: string) => void;
  overlayOpen: Accessor<boolean>;
}

export function createAppRoutingCoordinator(options: AppRoutingOptions) {
  const {
    route,
    navigation,
    runtime,
    platform,
    narrow,
    mobileGuest,
    session,
    currentCityId,
    isGuestHome,
    placesDesktop,
    placesSearchPending,
    placesSearchInput,
    trips,
    dragX,
  } = options;

  function loginDestination(nextPath: string): Route {
    return normalizeLoginDestination(nextPath);
  }

  function loginBackTarget(nextPath: string): Route {
    const target = loginDestination(nextPath);
    if (mobileGuest() && isTopLevelRoute(target)) return target;
    if (
      target.name === "trips" ||
      target.name === "messages" ||
      target.name === "me" ||
      target.name === "publish" ||
      target.name === "activity_edit"
    ) {
      return DEFAULT_ROUTE;
    }
    return target;
  }

  function navigate(
    input: RouteInput,
    updateAddress = true,
    routeOptions: { history?: "push" | "replace"; recordBack?: boolean } = {},
  ): void {
    navigation.navigate(input, updateAddress, routeOptions);
  }

  function goBack(fallback: Route): void {
    const target = navigation.goBack(fallback);
    if (target === null) return;
    if (
      target.route.name === "places" &&
      !placesDesktop() &&
      !narrow() &&
      target.placeId !== null
    ) {
      options.onPlaceSelection?.(target.placeId);
    } else if (target.route.name === "discover" && target.activityId !== null) {
      options.onActivitySelection?.(target.activityId);
    }
  }

  function goHome(): void {
    const target: Route = { name: "discover", cityId: currentCityId(), type: null, tagIds: [] };
    const current = route();
    if (
      current.name === "discover" &&
      current.cityId === target.cityId &&
      current.type === null &&
      current.tagIds.length === 0 &&
      options.discover.selectedActivityId() === null &&
      options.discover.detail() === null
    ) {
      return;
    }
    navigate(target, true, { history: "replace", recordBack: false });
  }

  function pressTab(key: TabKey): void {
    const cityId = currentCityId();
    let target: Route;
    if (key === "discover") target = { name: "discover", cityId, type: null, tagIds: [] };
    else if (key === "places") {
      if (placesDesktop() && route().name === "places") return;
      target = normalizeRoute({ name: "places", cityId });
    } else target = { name: key };
    if (
      !mobileGuest() &&
      (key === "trips" || key === "messages" || key === "me") &&
      session() === null
    ) {
      navigate({ name: "login", next: routeToPath(target), mode: "sign-in" });
      return;
    }
    if (key === "trips") {
      trips.setWhen("upcoming");
      trips.setRole(null);
    }
    navigate(target);
  }

  function publicPathForLogin(): string {
    const cur = route();
    if (mobileGuest() && cur.name === "places" && placesSearchPending()) {
      return routeToPath({ ...cur, q: placesSearchInput() });
    }
    if (mobileGuest() && isTopLevelRoute(cur)) return routeToPath(cur);
    if (isGuestHome() && cur.name === "discover") {
      return routeToPath({ name: "discover", cityId: cur.cityId, type: null, tagIds: [] });
    }
    if (
      cur.name === "trips" ||
      cur.name === "messages" ||
      cur.name === "me" ||
      cur.name === "publish" ||
      cur.name === "activity_edit" ||
      cur.name === "conversation" ||
      cur.name === "notices" ||
      cur.name === "notice" ||
      cur.name === "ask_host" ||
      cur.name === "login" ||
      cur.name === "verify_email" ||
      cur.name === "reset_password" ||
      cur.name === "about"
    ) {
      return "/";
    }
    return routeToPath(cur);
  }

  let lastCatalogPage: "discover" | "places" | null = null;

  function enterRoute(next: Route, previous?: Route): void {
    const catalogPage = next.name === "discover" || next.name === "places" ? next.name : null;
    if (catalogPage !== null && catalogPage !== lastCatalogPage) options.catalog.cache.revalidate();
    lastCatalogPage = catalogPage;
    if (next.name === "activity") void options.loadActivity(next.id);
    else if (next.name === "activity_edit") void options.activityForm.loadEdit(next.id);
    else if (next.name === "publish") options.activityForm.startPublish();
    else if (next.name === "places") {
      const sameList =
        placesDesktop() &&
        previous?.name === "places" &&
        routeToPath({ ...previous, placeId: null }) === routeToPath({ ...next, placeId: null });
      if (sameList && options.places.error() === null) options.reconcilePlaceSelection();
      else void options.places.reload();
      void options.catalog.cache.ensureTags();
    } else if (next.name === "place") void options.loadPlace(next.id);
    else if (next.name === "messages") {
      void options.messaging.loadConversations(true);
      void options.messaging.refreshUnread();
    } else if (next.name === "conversation") void options.messaging.loadConversation(next.id);
    else if (next.name === "notices") {
      options.messaging.ensureConversationsForPane();
      void options.messaging.loadNotices(true);
    } else if (next.name === "notice") {
      options.messaging.ensureConversationsForPane();
      void options.messaging.loadNotice(next.id);
    } else if (next.name === "ask_host") void options.messaging.loadAskHost(next.activityId);
    options.auth.enterRoute(next);
  }

  function applyRouteTransition(next: Route, previous: Route): void {
    options.discover.actionError.set(null);
    options.discover.notice.set(null);
    options.auth.loginError.set(null);
    options.confirm.dialog.set(null);
    options.cityDialogOpen.set(false);
    options.activityForm.locationDialogOpen.set(false);
    options.discover.tagSheetOpen.set(false);
    options.discover.tagSheetDraft.set([]);
    options.places.clearSearchTimer();
    options.places.tagSheetOpen.set(false);
    options.places.tagSheetDraft.set([]);
    if (next.name === "places") options.places.searchInput.set(next.q);
    else options.places.searchFocused.set(false);
    options.me.editing.set(false);
    options.account.resetProfileDraft();
    options.me.saveError.set(null);
    options.me.notice.set(null);
    options.account.resetEmailVerification();
    options.messaging.resetConversationTransient();
    if (next.name !== "activity_edit") options.activityForm.editId.set(null);

    if (next.name === "activity") {
      if (options.discover.detail()?.id !== next.id) {
        options.discover.detail.set(null);
        options.discover.members.set([]);
        options.discover.membersError.set(null);
        options.discover.membersLoading.set(false);
      }
      options.discover.detailError.set(null);
      options.discover.selectedActivityId.set(null);
    } else {
      options.discover.selectedActivityId.set(null);
      options.discover.detail.set(null);
      options.discover.detailError.set(null);
      options.discover.detailLoading.set(false);
      options.discover.members.set([]);
      options.discover.membersError.set(null);
      options.discover.membersLoading.set(false);
    }

    if (
      next.name !== "places" ||
      !placesDesktop() ||
      next.placeId !== options.places.selectedPlaceId()
    ) {
      options.resetPlaceDetail();
    }

    enterRoute(next, previous);
  }

  function narrowGesturesAllowed(): boolean {
    if (!narrow()) return false;
    if (runtime === null)
      return platform === "web" && session() === null && isTopLevelRoute(route());
    return platform === "ios" || platform === "android";
  }

  function narrowGestureBackAction(cur: Route): (() => void) | null {
    if (cur.name === "activity")
      return () => goBack({ name: "discover", cityId: currentCityId(), type: null, tagIds: [] });
    if (cur.name === "place")
      return () =>
        goBack({
          name: "places",
          cityId: currentCityId(),
          q: "",
          type: null,
          tagIds: [],
          hasOpen: false,
          placeId: null,
        });
    if (cur.name === "conversation" || cur.name === "notices")
      return () => goBack({ name: "messages" });
    if (cur.name === "notice") return () => goBack({ name: "notices" });
    if (cur.name === "appearance") return () => goBack({ name: "me" });
    if (cur.name === "ask_host") return () => goBack({ name: "activity", id: cur.activityId });
    if (cur.name === "login") return () => navigate(loginBackTarget(cur.next));
    return null;
  }

  const narrowGestureController = createNarrowGestureController({
    route,
    dragX,
    gesturesAllowed: narrowGesturesAllowed,
    overlayOpen: options.overlayOpen,
    backAction: narrowGestureBackAction,
    pressTab,
  });

  return {
    loginDestination,
    loginBackTarget,
    navigate,
    goBack,
    goHome,
    pressTab,
    publicPathForLogin,
    narrowSwipeHandlers: narrowGestureController.handlers,
    narrowPanActivation: narrowGestureController.panActivation,
    applyRouteTransition,
    enterRoute,
  };
}

export type AppRoutingCoordinator = ReturnType<typeof createAppRoutingCoordinator>;

function isTopLevelRoute(route: Route): boolean {
  return ["discover", "places", "trips", "messages", "me"].includes(route.name);
}
