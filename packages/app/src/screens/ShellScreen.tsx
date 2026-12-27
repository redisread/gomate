import { platform, Text, View, windowSize } from "nsh";
import type { PanActivation } from "nsh";
import type { TouchProps } from "nsh";
import { Icon, isAvailable, TabBar } from "nsh/mobile";
import type { TabBarItem } from "nsh/mobile";
import {
  guestColorsForTheme,
  type AppearancePreference,
  type ResolvedAppearance,
} from "../appearance/appearance";
import type { WebSession } from "../app/api";
import { accountAvatarUrl } from "../profile/avatar";
import { AboutPage } from "./AboutPage";
import { GuestHome } from "../guest-home/GuestHome";
import { ChristmasTree, SnowCap, SnowDrift } from "../appearance/festive";
import type { Route } from "../navigation/routes";
import type { ActivityPublic, LocationPublic, Me, Unread } from "../core/types";
import { BrandMark, UserAvatar } from "../appearance/warm-ui";
import type { Accessor, SignalBox } from "./access";
import type { SnowDecorationProps } from "./decorations";
import {
  isTabRootRoute,
  messagesBadge,
  NATIVE_TAB_ICONS,
  shouldUseNativeTabBar,
  tabIndexFor,
} from "../navigation/native-tabbar";
import { TABS, type TabKey } from "../navigation/tabs";
import type { AppearanceStore, MeStore, PlacesStore } from "../stores";

type ViewElement = ReturnType<typeof View>;
type AnimatedValue = ReturnType<typeof import("nsh").createAnimatedValue>;

interface ShellScreenWiring extends SnowDecorationProps {
  route: Accessor<Route>;
  narrow: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  session: Accessor<WebSession["user"] | null>;
  me: Accessor<Me | null>;
  networkOnline: Accessor<boolean>;
  profileEditing: Accessor<boolean>;
  profileNotice: Accessor<string | null>;
  narrowSwipeHandlers: TouchProps;
  narrowPanActivation: () => PanActivation | undefined;
  dragX: AnimatedValue;
  selectedTab: Accessor<TabKey>;
  pressTab: (key: TabKey) => void;
  unread: Accessor<Unread>;
  cityName: Accessor<string>;
  openCityDialog: () => void;
  navigate: (input: import("../navigation/routes").RouteInput) => void;
  goBack: (fallback: import("../navigation/routes").Route) => void;
  goHome: () => void;
  publicPathForLogin: () => string;
  accountNickname: Accessor<string>;
  accountInitial: Accessor<string>;
  pageContent: () => ViewElement;
  renderDialogs: () => ViewElement;
  profileEditPage: () => ViewElement;
  appearanceResolved: Accessor<ResolvedAppearance>;
  effectiveScheme: Accessor<"light" | "dark">;
  appearancePref: Accessor<AppearancePreference>;
  onSetFestiveDecorations: (enabled: boolean) => void;
  guestCityName: Accessor<string>;
  guestPlaces: Accessor<LocationPublic[]>;
  guestPlacesLoading: Accessor<boolean>;
  guestPlacesError: Accessor<string | null>;
  guestActivities: Accessor<ActivityPublic[]>;
  guestActivitiesLoading: Accessor<boolean>;
  guestActivitiesError: Accessor<string | null>;
  guestDrawnPlace: Accessor<LocationPublic | null>;
  guestDrawnK: Accessor<number>;
  guestDrawTick: Accessor<number>;
  guestExpandedActivities: SignalBox<boolean>;
  guestExpandedPlaces: SignalBox<boolean>;
  onOpenGuestLogin: (mode: "sign-in" | "sign-up") => void;
  onLoadGuestPlaces: () => Promise<void>;
  onLoadGuestActivities: () => Promise<void>;
  onDrawGuestPlace: () => void;
}

export interface ShellScreenProps extends SnowDecorationProps {
  ui: Pick<
    ShellScreenWiring,
    | "route"
    | "narrow"
    | "mobileGuest"
    | "cityName"
    | "openCityDialog"
    | "navigate"
    | "goBack"
    | "goHome"
    | "publicPathForLogin"
    | "accountNickname"
    | "accountInitial"
  >;
  identity: {
    session: Accessor<WebSession["user"] | null>;
    me: MeStore;
  };
  layout: Pick<
    ShellScreenWiring,
    | "networkOnline"
    | "profileEditing"
    | "profileNotice"
    | "narrowSwipeHandlers"
    | "narrowPanActivation"
    | "dragX"
    | "selectedTab"
    | "pressTab"
    | "unread"
  >;
  appearance: {
    store: AppearanceStore;
    onSetFestiveDecorations: (enabled: boolean) => void;
  };
  slots: Pick<ShellScreenWiring, "pageContent" | "renderDialogs" | "profileEditPage">;
  guest: {
    store: PlacesStore;
    guestCityName: Accessor<string>;
    guestDrawnPlace: Accessor<LocationPublic | null>;
    onOpenGuestLogin: (mode: "sign-in" | "sign-up") => void;
    onLoadGuestPlaces: () => Promise<void>;
    onLoadGuestActivities: () => Promise<void>;
    onDrawGuestPlace: () => void;
  };
}

export function renderShell(props: ShellScreenProps) {
  return createShellViews(props).renderShell();
}

export function renderSessionStartup(props: ShellScreenProps) {
  return createShellViews(props).renderSessionStartup();
}

export function renderGuestHome(props: ShellScreenProps) {
  return createShellViews(props).renderGuestHome();
}

export function renderAboutPage(props: ShellScreenProps) {
  return createShellViews(props).renderAboutPage();
}

function createShellViews(props: ShellScreenProps) {
  const { ui, identity, layout, appearance, slots, guest } = props;
  const route = () => ui.route();
  const narrow = () => ui.narrow();
  const mobileGuest = () => ui.mobileGuest();
  const session = () => identity.session();
  const me = () => identity.me.profile();
  const networkOnline = () => layout.networkOnline();
  const profileEditing = () => layout.profileEditing();
  const profileNotice = () => layout.profileNotice();
  const narrowSwipeHandlers = layout.narrowSwipeHandlers;
  const narrowPanActivation = layout.narrowPanActivation;
  const dragX = layout.dragX;
  const selectedTab = () => layout.selectedTab();
  const pressTab = (key: TabKey) => layout.pressTab(key);
  const unreadTotal = () => (session() === null ? 0 : layout.unread().total);
  const hasDecoration = props.hasDecoration;
  const cityName = () => ui.cityName();
  const openCityDialog = () => ui.openCityDialog();
  const navigate = ui.navigate;
  const goHome = ui.goHome;
  const publicPathForLogin = () => ui.publicPathForLogin();
  const accountNickname = () => ui.accountNickname();
  const accountInitial = () => ui.accountInitial();
  const pageContent = () => slots.pageContent();
  const renderDialogs = () => slots.renderDialogs();
  const profileEditPage = () => slots.profileEditPage();
  const appearanceResolved = () => appearance.store.appearanceResolved();
  const effectiveScheme = () => appearance.store.effectiveScheme();
  const appearancePref = () => appearance.store.appearancePref();
  const setFestiveDecorations = (enabled: boolean) => appearance.onSetFestiveDecorations(enabled);
  const guestCityName = () => guest.guestCityName();
  const guestPlaces = () => guest.store.guestPlaces();
  const guestPlacesLoading = () => guest.store.guestPlacesLoading();
  const guestPlacesError = () => guest.store.guestPlacesError();
  const guestActivities = () => guest.store.guestActivities();
  const guestActivitiesLoading = () => guest.store.guestActivitiesLoading();
  const guestActivitiesError = () => guest.store.guestActivitiesError();
  const guestDrawnPlace = () => guest.guestDrawnPlace();
  const guestDrawnK = () => guest.store.guestDrawnK();
  const guestDrawTick = () => guest.store.guestDrawTick();
  const guestExpandedActivities = guest.store.guestExpandedActivities;
  const guestExpandedPlaces = guest.store.guestExpandedPlaces;
  const openGuestLogin = (mode: "sign-in" | "sign-up") => guest.onOpenGuestLogin(mode);
  const loadGuestPlaces = () => guest.onLoadGuestPlaces();
  const loadGuestActivities = () => guest.onLoadGuestActivities();
  const drawGuestPlace = () => guest.onDrawGuestPlace();

  // Real iOS hosts only: the system UITabBar (Liquid Glass on iOS 26+). The
  // Web/desktop hosts and the headless test runner keep the self-drawn bar.
  const nativeTabBar = () => shouldUseNativeTabBar(platform, isAvailable);

  function nativeTabItems(total: number): TabBarItem[] {
    const badge = messagesBadge(total);
    return TABS.map((tab) => {
      const icons = NATIVE_TAB_ICONS[tab.key];
      return {
        title: tab.label,
        icon: <Icon symbol={icons.icon} />,
        selectedIcon:
          icons.selectedIcon === undefined ? null : <Icon symbol={icons.selectedIcon} />,
        badge: tab.key === "messages" ? badge : null,
      };
    });
  }

  // `fill` tabs split the row evenly (narrow bottom nav); non-fill tabs keep
  // their natural width inside the wide top bar.
  function renderTabItems(fill: boolean) {
    return (
      <Each of={TABS} key={(entry) => entry.key}>
        {(entry) => {
          const tab = entry();
          return (
            <View
              testID={`nav-${tab.key}`}
              role="tab"
              accessibilityState={{ selected: selectedTab() === tab.key }}
              onPress={() => pressTab(tab.key)}
              class={
                fill
                  ? selectedTab() === tab.key
                    ? "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-2 py-2"
                    : "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) px-2 py-2 active:bg-(--amber-soft)"
                  : selectedTab() === tab.key
                    ? "min-h-11 flex-row items-center justify-center gap-1 rounded-(--radius-chip) bg-primary px-4 py-2.5"
                    : "min-h-11 flex-row items-center justify-center gap-1 rounded-(--radius-chip) px-4 py-2.5 active:bg-(--amber-soft)"
              }
            >
              <Text
                class={
                  selectedTab() === tab.key
                    ? "text-sm font-bold text-primary-foreground"
                    : fill
                      ? "text-sm text-muted-foreground"
                      : "text-sm text-(--ink-2)"
                }
              >
                {tab.label}
              </Text>
              <If when={tab.key === "messages" && unreadTotal() > 0}>
                <View
                  testID="nav-messages-badge"
                  class="min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5"
                >
                  <Text class="text-xs font-semibold text-destructive-foreground">
                    {unreadTotal() > 99 ? "99+" : String(unreadTotal())}
                  </Text>
                </View>
              </If>
            </View>
          );
        }}
      </Each>
    );
  }

  function wideSplitRoute(): boolean {
    const cur = route();
    if (narrow()) return false;
    if (cur.name === "discover" || cur.name === "places") return true;
    if ((cur.name === "messages" || cur.name === "conversation") && session() !== null) return true;
    if ((cur.name === "notices" || cur.name === "notice") && session() !== null) return true;
    return false;
  }

  function renderHomeEntry(testID: string) {
    return (
      <View
        testID={testID}
        role="button"
        accessibilityLabel="返回首页"
        onPress={goHome}
        class="min-h-11 min-w-11 flex-row items-center gap-2 rounded-(--radius-chip) px-1.5 active:bg-(--amber-soft) focus:ring-2 focus:ring-(--ring)"
      >
        <BrandMark size={24} hat={hasDecoration("santa_hat")} />
        <Text class="text-base font-extrabold tracking-tight text-foreground">GoMate</Text>
      </View>
    );
  }

  function renderShell() {
    return (
      <View testID="app-shell" class="flex-1">
        <If when={!networkOnline()}>
          <View
            testID="offline-banner"
            class="border-b border-(--amber-border) bg-(--amber-soft) px-4 py-2"
          >
            <Text class="text-xs font-semibold text-(--amber-ink)">
              现在没有网络，先给你看之前缓存的内容；你发的新消息会在联网后自动送出。
            </Text>
          </View>
        </If>
        <If when={narrow()}>
          <If when={profileEditing()}>{profileEditPage()}</If>
          <If when={!profileEditing()}>
            <View testID="shell-narrow" class="flex-1 overflow-hidden">
              <View
                testID="narrow-swipe-surface"
                class="flex-1 overflow-hidden"
                panActivation={narrowPanActivation()}
                {...narrowSwipeHandlers}
              >
                <View
                  testID="narrow-swipe-content"
                  class="flex-1 bg-background"
                  style={{ translate: dragX }}
                >
                  <View
                    testID="topbar-narrow"
                    class={
                      mobileGuest()
                        ? "flex-row items-center gap-2 border-b border-border bg-(--bg-soft) px-3 py-3"
                        : "flex-row items-center justify-between border-b border-border bg-(--bg-soft) px-5 py-3"
                    }
                    style={{ position: "relative" }}
                  >
                    <If when={mobileGuest()}>
                      <View
                        testID="guest-login"
                        role="button"
                        onPress={() => openGuestLogin("sign-in")}
                        class="h-9 items-center justify-center rounded-(--radius-chip) bg-primary px-3 active:bg-(--amber-deep)"
                      >
                        <Text class="text-sm font-bold text-primary-foreground">登录 / 注册</Text>
                      </View>
                    </If>
                    <View class="flex-row items-center gap-2">
                      {renderHomeEntry("home-entry-narrow")}
                      <If
                        when={
                          hasDecoration("tree") && (!mobileGuest() || windowSize().width >= 375)
                        }
                      >
                        <ChristmasTree testID="festive-tree" size={24} />
                      </If>
                    </View>
                    <If when={mobileGuest()}>
                      <View class="flex-1" />
                    </If>
                    <If when={showNarrowCitySwitch()}>
                      <View
                        testID="city-switch"
                        role="button"
                        onPress={openCityDialog}
                        class="flex-row items-center gap-1 rounded-(--radius-chip) border border-border bg-card px-3 py-1.5"
                        style={{ flexShrink: 1, minWidth: 0 }}
                      >
                        <Text
                          testID="city-name"
                          style={{ numberOfLines: 1, textOverflow: "ellipsis", flexShrink: 1 }}
                          class="text-sm font-medium text-(--ink-2)"
                        >
                          {`${cityName()} ⌄`}
                        </Text>
                      </View>
                    </If>
                    <If when={hasDecoration("snow")}>
                      <SnowCap
                        testID="festive-snow-cap-topbar-narrow"
                        placement="bottom"
                        thickness={11}
                        mounds={4}
                      />
                    </If>
                  </View>
                  <View class="flex-1" style={{ position: "relative" }}>
                    <If when={hasDecoration("snow")}>
                      <SnowCap testID="festive-snow-cap-page-narrow" thickness={8} mounds={2} />
                    </If>
                    {pageContent()}
                  </View>
                </View>
              </View>
              <If when={nativeTabBar()}>
                <If when={isTabRootRoute(route())}>
                  <TabBar
                    testID="bottom-nav"
                    items={nativeTabItems(unreadTotal())}
                    selectedIndex={tabIndexFor(selectedTab())}
                    onChange={(event) => {
                      const tab = TABS[event.index];
                      if (tab !== undefined) pressTab(tab.key);
                    }}
                  />
                </If>
              </If>
              <If when={!nativeTabBar()}>
                <View
                  testID="bottom-nav"
                  role="tablist"
                  class="flex-row items-center justify-around gap-1 border-t border-border bg-card px-2 py-2"
                  style={{ position: "relative" }}
                >
                  <If when={hasDecoration("snow")}>
                    <SnowDrift testID="festive-snow-drift-bottom-nav" placement="top" height={18} />
                  </If>
                  {renderTabItems(true)}
                </View>
              </If>
            </View>
          </If>
        </If>
        <If when={!narrow()}>
          <View testID="shell-wide" class="flex-1">
            <View
              testID="topbar-wide"
              class="min-h-[60px] flex-row items-center gap-3 border-b border-border bg-(--bg-soft) px-4 py-2"
              style={{ position: "relative" }}
            >
              <View class="flex-row items-center gap-2">
                {renderHomeEntry("home-entry-wide")}
                <If when={hasDecoration("tree")}>
                  <ChristmasTree testID="festive-tree" size={24} />
                </If>
              </View>
              <View
                testID="city-switch"
                role="button"
                onPress={openCityDialog}
                class="flex-row items-center gap-1 rounded-(--radius-chip) border border-border bg-card px-3 py-1.5"
              >
                <Text testID="city-name" class="text-sm font-medium text-(--ink-2)">
                  {`${cityName()} ⌄`}
                </Text>
              </View>
              <View testID="wide-nav" role="tablist" class="flex-row items-center gap-1">
                {renderTabItems(false)}
              </View>
              <View class="flex-1" />
              <View testID="topbar-account" class="flex-row items-center">
                <If when={session() === null}>
                  <View
                    testID="account-login"
                    role="button"
                    onPress={() =>
                      navigate({
                        name: "login",
                        next: publicPathForLogin(),
                        mode: "sign-in",
                      })
                    }
                    class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
                  >
                    <Text class="text-base font-semibold text-(--ink-2)">登录</Text>
                  </View>
                </If>
                <If when={session() !== null}>
                  <View
                    testID="account-profile"
                    role="button"
                    onPress={() => navigate({ name: "me" })}
                    class="min-h-11 flex-row items-center gap-2 rounded-(--radius-field) px-2 py-1 active:bg-(--amber-soft)"
                  >
                    <UserAvatar
                      userId={session()?.id ?? null}
                      avatarUrl={accountAvatarUrl(me(), session()?.image)}
                      name={accountNickname()}
                      initial={accountInitial()}
                      sizeClass="h-8 w-8"
                      textClass="text-sm font-bold text-primary-foreground"
                      tone="self"
                      hat={hasDecoration("santa_hat")}
                    />
                    <Text
                      testID="account-nickname"
                      class="max-w-[140px] text-sm font-bold text-foreground"
                    >
                      {accountNickname()}
                    </Text>
                  </View>
                </If>
              </View>
              <If when={hasDecoration("snow")}>
                <SnowCap
                  testID="festive-snow-cap-topbar-wide"
                  placement="bottom"
                  thickness={14}
                  mounds={4}
                />
              </If>
            </View>
            <View testID="shell-main" class="flex-1" style={{ position: "relative" }}>
              <If when={hasDecoration("snow") && !wideSplitRoute()}>
                <SnowCap testID="festive-snow-cap-page-main" thickness={9} mounds={3} />
              </If>
              {pageContent()}
            </View>
          </View>
        </If>
        <If when={profileNotice() !== null}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: narrow() ? 84 : 24,
              alignItems: "center",
            }}
          >
            <View
              testID="profile-toast"
              class="flex-row items-center gap-1.5 rounded-(--radius-chip) bg-foreground px-4 py-2.5 shadow-card"
            >
              <Text class="text-base font-bold text-primary">✓</Text>
              <Text testID="profile-notice" class="text-sm font-semibold text-card">
                {profileNotice() ?? ""}
              </Text>
            </View>
          </View>
        </If>
        {renderDialogs()}
      </View>
    );
  }

  function showNarrowCitySwitch(): boolean {
    const cur = route();
    return cur.name === "discover" || cur.name === "places" || cur.name === "place";
  }

  function renderSessionStartup() {
    return (
      <View
        testID="session-startup"
        role="status"
        accessibilityLabel="加载中…"
        style={{
          flex: 1,
          backgroundColor: guestColorsForTheme(appearanceResolved().themeId, effectiveScheme()).bg,
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
        }}
      >
        <BrandMark size={56} hat={hasDecoration("santa_hat")} />
        <Text
          style={{
            fontSize: 14,
            color: guestColorsForTheme(appearanceResolved().themeId, effectiveScheme()).muted,
          }}
        >
          加载中…
        </Text>
      </View>
    );
  }

  function renderGuestHome() {
    return (
      <View style={{ flex: 1 }}>
        <GuestHome
          narrow={narrow}
          width={() => windowSize().width}
          cityName={guestCityName}
          places={guestPlaces}
          placesLoading={guestPlacesLoading}
          placesError={guestPlacesError}
          activities={guestActivities}
          activitiesLoading={guestActivitiesLoading}
          activitiesError={guestActivitiesError}
          drawn={guestDrawnPlace}
          drawnK={guestDrawnK}
          drawTick={guestDrawTick}
          expandedActivities={guestExpandedActivities}
          expandedPlaces={guestExpandedPlaces}
          onOpenCity={openCityDialog}
          onLogin={() => openGuestLogin("sign-in")}
          onRegister={() => openGuestLogin("sign-up")}
          onAbout={() => navigate({ name: "about" })}
          onRetryPlaces={() => {
            void loadGuestPlaces();
          }}
          onRetryActivities={() => {
            void loadGuestActivities();
          }}
          onDraw={drawGuestPlace}
          onToggleActivities={() => guestExpandedActivities.set(!guestExpandedActivities())}
          onTogglePlaces={() => guestExpandedPlaces.set(!guestExpandedPlaces())}
          onOpenPlace={(id) => navigate({ name: "place", id })}
          onOpenActivity={(id) => navigate({ name: "activity", id })}
          colors={() => guestColorsForTheme(appearanceResolved().themeId, effectiveScheme())}
          decorations={() => appearanceResolved().decorations}
          festiveCampaign={() => appearanceResolved().campaign !== null}
          festiveOn={() => appearancePref().festive_decorations}
          onToggleFestive={() => {
            setFestiveDecorations(!appearancePref().festive_decorations);
          }}
        />
        {renderDialogs()}
      </View>
    );
  }

  function renderAboutPage() {
    return (
      <AboutPage
        narrow={narrow}
        colors={() => guestColorsForTheme(appearanceResolved().themeId, effectiveScheme())}
        signedIn={() => session() !== null}
        onBackHome={() =>
          props.ui.goBack({ name: "discover", cityId: null, type: null, tagIds: [] })
        }
        onLogin={() => openGuestLogin("sign-in")}
        onRegister={() => openGuestLogin("sign-up")}
        hasSnow={() => hasDecoration("snow")}
      />
    );
  }

  return { renderShell, renderSessionStartup, renderGuestHome, renderAboutPage };
}
