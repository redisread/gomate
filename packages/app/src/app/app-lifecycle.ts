import { effect, untracked, UrlScheme } from "nsh";
import type { AppearanceStore } from "../stores/appearance";
import type { CatalogStore } from "../stores/catalog";
import type { DiscoverStore } from "../stores/discover";
import type { MeStore } from "../stores/me";
import type { MessagingStore } from "../stores/messaging";
import type { NavigationStore } from "../stores/navigation";
import type { TripsStore } from "../stores/trips";
import type { AppRuntime, SessionUser } from "./runtime";
import type { Route } from "../navigation/routes";
import type { Accessor, SignalBox } from "../screens/access";
import { applyAppearanceTheme, resetAppearanceTheme } from "../appearance/appearance";
import { createLifecycleScheduler } from "../core/lifecycle-scheduler";

const FOREGROUND_POLL_MS = 20000;
const PROFILE_NOTICE_MS = 2500;

type LifecycleReader = Parameters<typeof createLifecycleScheduler>[0]["readState"];

export interface AppLifecycleOptions {
  runtime: AppRuntime | null;
  route: Accessor<Route>;
  session: SignalBox<SessionUser | null>;
  sessionReady: Accessor<boolean>;
  isIdentityRoute: (route: Route) => boolean;
  isGuestHome: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  networkOnline: Accessor<boolean>;
  lifecycle: LifecycleReader;
  catalog: CatalogStore;
  discover: DiscoverStore;
  trips: TripsStore;
  me: MeStore;
  appearance: AppearanceStore;
  messaging: MessagingStore;
  navigation: NavigationStore;
  actions: {
    navigate: (input: Parameters<NavigationStore["navigate"]>[0], updateAddress?: boolean) => void;
    enterRoute: (next: Route, previous?: Route) => void;
    refreshNativeProfile: () => Promise<void>;
    closePoster: () => void;
    loadSession: () => Promise<void>;
    reconcilePlaceSelection: () => void;
  };
  guest: {
    loadPlaces: () => Promise<void>;
    loadActivities: () => Promise<void>;
  };
  start: Route;
  parseRoute: (url: string) => Route | null;
  routeToPath: (route: Route) => string;
  placesLayout: Accessor<boolean>;
}

export function installAppLifecycle(options: AppLifecycleOptions): void {
  const {
    runtime,
    route,
    session,
    sessionReady,
    isIdentityRoute,
    isGuestHome,
    mobileGuest,
    networkOnline,
    lifecycle,
    catalog,
    discover,
    trips,
    me,
    appearance,
    messaging,
    actions,
    guest,
    start,
    parseRoute,
    routeToPath,
    placesLayout,
  } = options;

  const resetNativeSession = (): void => {
    void messaging.localLifecycle.release();
    session.set(null);
    messaging.resetPrivateState();
    me.profile.set(null);
    me.editing.set(false);
    me.resetDraft();
    me.resetVerification();
    trips.reset();
  };

  effect(() => {
    if (runtime === null || runtime.onSessionExpired === undefined) return;
    return runtime.onSessionExpired(() => {
      untracked(resetNativeSession);
      actions.navigate({ name: "discover", cityId: null, type: null, tagIds: [] });
    });
  });

  const lifecycleScheduler = createLifecycleScheduler({
    readState: lifecycle,
    readNetworkOnline: networkOnline,
    enabled: () => session() !== null,
    intervalMs: FOREGROUND_POLL_MS,
    onForeground: () => {
      if (session() === null) return;
      void actions.refreshNativeProfile();
      void messaging.refreshConversationsFullQuiet();
      const id = session()?.id ?? null;
      if (id !== null) void appearance.syncAccountAppearance(id);
    },
    onTick: () => {
      void messaging.pollForeground();
    },
  });
  effect(() => {
    session();
    lifecycle();
    lifecycleScheduler.update();
  });
  effect(() => {
    return () => lifecycleScheduler.dispose();
  });

  effect(() => {
    const cur = route();
    const ready = sessionReady();
    if (!ready) {
      if (!isIdentityRoute(cur)) {
        untracked(() => void actions.loadSession());
      }
      return;
    }
    if (cur.name !== "discover") return;
    if (isGuestHome()) {
      untracked(() => {
        void guest.loadPlaces();
        void guest.loadActivities();
      });
    } else {
      untracked(() => void discover.reload());
    }
  });

  effect(() => {
    if (!mobileGuest()) return;
    untracked(() => {
      if (options.navigation.shareOpen()) options.navigation.shareOpen.set(false);
      if (options.navigation.placeShareOpen()) options.navigation.placeShareOpen.set(false);
      if (options.navigation.posterOpen()) actions.closePoster();
    });
  });

  let lastSessionId: string | null = null;
  effect(() => {
    const id = session()?.id ?? null;
    if (id === lastSessionId) return;
    const previous = lastSessionId;
    lastSessionId = id;
    if (previous !== null || id === null) messaging.resetPrivateState();
    if (id === null && previous !== null) void messaging.localLifecycle.release();
    if (id !== null) {
      void messaging.localLifecycle.ensure(id);
      void messaging.refreshUnread();
      void appearance.syncAccountAppearance(id);
      const cur = route();
      if (cur.name === "messages" && !messaging.conversationsLoading()) {
        void messaging.loadConversations(true);
      } else if (cur.name === "conversation" && !messaging.conversationLoading()) {
        void messaging.loadConversation(cur.id);
      } else if (cur.name === "notices" && !messaging.noticesLoading()) {
        messaging.ensureConversationsForPane();
        void messaging.loadNotices(true);
      } else if (cur.name === "notice" && !messaging.noticeLoading()) {
        messaging.ensureConversationsForPane();
        void messaging.loadNotice(cur.id);
      } else if (cur.name === "ask_host" && !messaging.askActivityLoading()) {
        void messaging.loadAskHost(cur.activityId);
      }
    }
  });

  effect(() => {
    if (session() === null) return;
    const cur = route();
    if (cur.name === "me") untracked(() => void me.reload());
    if (cur.name === "trips") untracked(() => void trips.reload());
  });

  effect(() => {
    messaging.localLifecycle.applyOnline(
      networkOnline(),
      () => session() !== null,
      (client) => {
        void client.flush();
        void messaging.pollForeground();
      },
    );
  });

  effect(() => {
    const resolved = appearance.appearanceResolved();
    queueMicrotask(() => applyAppearanceTheme(resolved.themeId, resolved.mode));
  });
  effect(() => {
    return () => queueMicrotask(() => resetAppearanceTheme());
  });

  effect(() => {
    const message = me.notice();
    if (message === null) return;
    const timer = setTimeout(() => {
      if (me.notice() === message) me.notice.set(null);
    }, PROFILE_NOTICE_MS);
    return () => clearTimeout(timer);
  });

  effect(() => {
    const seconds = me.verificationCooldown();
    if (seconds <= 0) return;
    const timer = setTimeout(() => {
      const current = me.verificationCooldown();
      if (current > 0) me.verificationCooldown.set(current - 1);
    }, 1000);
    return () => clearTimeout(timer);
  });

  let lastPlacesLayout: boolean | undefined;
  effect(() => {
    if (!sessionReady()) return;
    const compact = placesLayout();
    if (lastPlacesLayout === compact) return;
    lastPlacesLayout = compact;
    untracked(actions.reconcilePlaceSelection);
  });

  try {
    const follow = ({ url }: { url: string }) => {
      const next = parseRoute(url);
      if (next === null) return;
      if (routeToPath(route()) === routeToPath(next)) return;
      actions.navigate(next, false);
    };
    UrlScheme.on("change", follow);
    UrlScheme.on("open", follow);
    if (runtime !== null) UrlScheme.on("open", () => void actions.refreshNativeProfile());
  } catch {
    // Some hosts have no address bar yet. Host params seed the first route.
  }

  if (start.name === "login") {
    void actions.loadSession();
    actions.enterRoute(start);
  } else if (start.name === "verify_email" || start.name === "reset_password") {
    actions.enterRoute(start);
  } else {
    void actions.loadSession();
    void catalog.cache.ensureCities().catch(() => undefined);
    actions.enterRoute(start);
  }
}
