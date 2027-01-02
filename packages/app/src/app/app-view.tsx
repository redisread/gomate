import { Text, View, createAnimatedValue } from "nsh";
import type { PanActivation } from "nsh";
import type { WebSession } from "./api";
import { defaultAvatarUrl } from "../profile/avatar";
import { apiOrigin } from "./api";
import {
  type AppearanceMode,
  type AppearancePreference,
  type ResolvedAppearance,
} from "../appearance/appearance";
import type { DraftAccessors } from "../screens/PublishEditScreen";
import { routeToPath, type Route, type RouteInput } from "../navigation/routes";
import {
  type ActivityFormStore,
  type AppearanceStore,
  type AuthStore,
  type ConfirmStore,
  type DiscoverStore,
  type MeStore,
  type MessagingStore,
  type NavigationStore,
  type PlacesStore,
  type SharingStore,
  type TripsStore,
} from "../stores";
import { GuestTabPrompt } from "../screens/GuestTabPrompt";
import { LoginScreen, ResetPasswordScreen, VerifyEmailScreen } from "../screens/AuthScreens";
import {
  renderAboutPage,
  renderGuestHome,
  renderSessionStartup,
  renderShell,
  type ShellScreenProps,
} from "../screens/ShellScreen";
import { pageContent, type PageContentScreenProps } from "../screens/PageContentScreen";
import { renderDialogs, type DialogsScreenProps } from "../screens/DialogsScreen";
import { messagesListContent, type MessagesScreenProps } from "../screens/MessagesScreen";
import { meContent, profileEditPage, type MeScreenProps } from "../screens/MeScreen";
import type { TabKey } from "../navigation/tabs";
import type { Accessor, SignalBox } from "../screens/access";
import type { ActivityDetail, City, LocationPublic, Tag } from "../core/types";
import { TripsScreen } from "../screens/TripsScreen";
import type { PlatformHost } from "./platform";
import type { AppAccountCoordinator } from "./app-account-coordinator";
import type { AppContentCoordinator } from "./app-content-coordinator";
import type { AppRoutingCoordinator } from "./app-routing";

export interface AppViewCompositionOptions {
  route: Accessor<Route>;
  sessionReady: Accessor<boolean>;
  isIdentityRoute: (route: Route) => boolean;
  isGuestHome: Accessor<boolean>;
  narrow: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  session: Accessor<WebSession["user"] | null>;
  cityName: Accessor<string>;
  currentCityId: Accessor<string | null>;
  now: () => number;
  accountNickname: Accessor<string>;
  accountInitial: Accessor<string>;
  activityCache: Record<string, ActivityDetail>;
  networkOnline: Accessor<boolean>;
  dragX: ReturnType<typeof createAnimatedValue>;
  auth: AuthStore;
  routing: AppRoutingCoordinator;
  catalog: import("../stores").CatalogStore;
  appearance: { store: AppearanceStore; typePulse: ReturnType<typeof createAnimatedValue> };
  discover: { store: DiscoverStore; memberTipId: SignalBox<string | null> };
  places: { store: PlacesStore; desktop: Accessor<boolean> };
  activityForm: ActivityFormStore;
  me: MeStore;
  meEditing: Accessor<boolean>;
  account: AppAccountCoordinator;
  messaging: MessagingStore;
  confirm: ConfirmStore;
  navigationStore: NavigationStore;
  sharing: SharingStore;
  posterExportHost: PlatformHost["posterExport"];
  mapLauncherHost: PlatformHost["mapLauncher"];
  trips: TripsStore;
  content: AppContentCoordinator;
}

export interface AppViewOptions {
  route: Accessor<Route>;
  sessionReady: Accessor<boolean>;
  isIdentityRoute: (route: Route) => boolean;
  isGuestHome: Accessor<boolean>;
  narrow: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  session: Accessor<WebSession["user"] | null>;
  cityName: Accessor<string>;
  currentCityId: Accessor<string | null>;
  now: () => number;
  currentActivityId: Accessor<string | null>;
  currentPlaceId: Accessor<string | null>;
  accountNickname: Accessor<string>;
  accountInitial: Accessor<string>;
  activityCache: Record<string, ActivityDetail>;
  networkOnline: Accessor<boolean>;
  dragX: ReturnType<typeof createAnimatedValue>;
  narrowSwipeHandlers: ShellScreenProps["layout"]["narrowSwipeHandlers"];
  narrowPanActivation: () => PanActivation | undefined;
  auth: AuthStore;
  navigation: {
    navigate: (input: RouteInput) => void;
    goBack: (fallback: Route) => void;
    goHome: () => void;
    loginBackTarget: (nextPath: string) => Route;
    publicPathForLogin: () => string;
    pressTab: (key: TabKey) => void;
    goToLogin: () => void;
  };
  catalog: {
    tags: Accessor<Tag[]>;
    cities: Accessor<City[]>;
    citiesError: Accessor<string | null>;
    citiesLoaded: Accessor<boolean>;
    cityDialogOpen: SignalBox<boolean>;
    cityDraft: SignalBox<string | null>;
    applyCity: () => void;
  };
  appearance: {
    store: AppearanceStore;
    typePulse: ReturnType<typeof createAnimatedValue>;
    effectiveScheme: Accessor<"light" | "dark">;
    appearanceResolved: Accessor<ResolvedAppearance>;
    appearancePref: Accessor<AppearancePreference>;
    appearanceSyncError: Accessor<string | null>;
    setModePreference: (mode: AppearanceMode) => void;
  };
  discover: {
    store: DiscoverStore;
    discoverRouteForBack: () => Route;
    placesRouteForBack: () => Route;
    memberTipId: SignalBox<string | null>;
    loadActivity: (id: string) => Promise<void>;
    loadMembers: (id: string) => Promise<void>;
    openShare: () => void;
    join: () => Promise<void>;
    openConfirm: (dialog: Parameters<ConfirmStore["open"]>[0]) => void;
    openPlaceShare: () => void;
  };
  places: {
    store: PlacesStore;
    desktop: Accessor<boolean>;
    selectPlace: (id: string) => void;
    searchFocused: SignalBox<boolean>;
    changeSearch: (value: string) => void;
    commitSearch: (raw: string) => void;
    clearSearch: () => void;
    pressType: (value: string | null) => void;
    toggleOpenOnly: () => void;
    clearFilters: () => void;
    addTag: (id: string) => void;
    removeTag: (id: string) => void;
    openTagSheet: () => void;
  };
  activityForm: ActivityFormStore;
  me: {
    store: MeStore;
    profileEditing: Accessor<boolean>;
    openProfileEdit: () => void;
    openCityDialog: () => void;
    requestSignOut: () => void;
    sendEmailVerification: () => void;
    loadMe: () => void;
    pickProfileAvatar: () => void;
    resetProfileAvatar: () => void;
    rollProfileAvatar: () => void;
    requestCloseProfileEdit: () => void;
    saveProfile: () => void;
  };
  messaging: MessagingStore;
  confirm: ConfirmStore;
  navigationStore: NavigationStore;
  sharing: SharingStore;
  posterExportHost: PlatformHost["posterExport"];
  mapLauncherHost: PlatformHost["mapLauncher"];
  trips: TripsStore;
  guest: {
    store: PlacesStore;
    guestCityName: Accessor<string>;
    guestDrawnPlace: Accessor<LocationPublic | null>;
    openGuestLogin: (mode: "sign-in" | "sign-up") => void;
    loadGuestPlaces: () => Promise<void>;
    loadGuestActivities: () => Promise<void>;
    drawGuestPlace: () => void;
  };
}

type ViewElement = ReturnType<typeof View>;

export function renderAppViewFromController(input: AppViewCompositionOptions) {
  const { routing, catalog, appearance, discover, places, activityForm, account, content } = input;
  return renderAppView({
    route: input.route,
    sessionReady: input.sessionReady,
    isIdentityRoute: input.isIdentityRoute,
    isGuestHome: input.isGuestHome,
    narrow: input.narrow,
    mobileGuest: input.mobileGuest,
    session: input.session,
    cityName: input.cityName,
    currentCityId: input.currentCityId,
    now: input.now,
    currentActivityId: content.currentActivityId,
    currentPlaceId: content.currentPlaceId,
    accountNickname: input.accountNickname,
    accountInitial: input.accountInitial,
    activityCache: input.activityCache,
    networkOnline: input.networkOnline,
    dragX: input.dragX,
    narrowSwipeHandlers: routing.narrowSwipeHandlers,
    narrowPanActivation: routing.narrowPanActivation,
    auth: input.auth,
    navigation: {
      navigate: routing.navigate,
      goBack: routing.goBack,
      goHome: routing.goHome,
      loginBackTarget: routing.loginBackTarget,
      publicPathForLogin: routing.publicPathForLogin,
      pressTab: routing.pressTab,
      goToLogin: () => routing.navigate({ name: "login", next: "/", mode: "sign-in" }),
    },
    catalog: {
      tags: catalog.tags,
      cities: catalog.cities,
      citiesError: catalog.citiesError,
      citiesLoaded: catalog.citiesLoaded,
      cityDialogOpen: content.cityDialogOpen,
      cityDraft: content.cityDraft,
      applyCity: content.applyCity,
    },
    appearance: {
      store: appearance.store,
      typePulse: appearance.typePulse,
      appearanceResolved: appearance.store.appearanceResolved,
      effectiveScheme: appearance.store.effectiveScheme,
      appearancePref: appearance.store.appearancePref,
      appearanceSyncError: appearance.store.appearanceSyncError,
      setModePreference: appearance.store.setModePreference,
    },
    discover: {
      store: discover.store,
      discoverRouteForBack: content.discoverRouteForBack,
      placesRouteForBack: content.placesRouteForBack,
      memberTipId: discover.memberTipId,
      loadActivity: content.loadActivity,
      loadMembers: discover.store.loadMembersFor,
      openShare: input.sharing.openShare,
      join: discover.store.joinCurrent,
      openConfirm: input.confirm.open,
      openPlaceShare: input.sharing.openPlaceShare,
    },
    places: {
      store: places.store,
      desktop: places.desktop,
      selectPlace: content.selectPlace,
      searchFocused: places.store.searchFocused,
      changeSearch: places.store.changeConfiguredSearch,
      commitSearch: places.store.commitConfiguredSearch,
      clearSearch: places.store.clearConfiguredSearch,
      pressType: places.store.pressType,
      toggleOpenOnly: places.store.toggleOpenOnly,
      clearFilters: places.store.clearConfiguredFilters,
      addTag: places.store.addTag,
      removeTag: places.store.removeTag,
      openTagSheet: places.store.openTagSheetConfigured,
    },
    activityForm,
    me: {
      store: input.me,
      profileEditing: input.meEditing,
      openProfileEdit: account.openProfileEdit,
      openCityDialog: content.openCityDialog,
      requestSignOut: account.requestSignOut,
      sendEmailVerification: () => void account.sendEmailVerification(),
      loadMe: () => void account.loadMe(),
      pickProfileAvatar: () => void account.pickProfileAvatar(),
      resetProfileAvatar: account.resetProfileAvatar,
      rollProfileAvatar: account.rollProfileAvatar,
      requestCloseProfileEdit: account.requestCloseProfileEdit,
      saveProfile: () => void account.saveProfile(),
    },
    messaging: input.messaging,
    confirm: input.confirm,
    navigationStore: input.navigationStore,
    sharing: input.sharing,
    posterExportHost: input.posterExportHost,
    mapLauncherHost: input.mapLauncherHost,
    trips: input.trips,
    guest: {
      store: places.store,
      guestCityName: content.guestCityName,
      guestDrawnPlace: content.guestDrawnPlace,
      openGuestLogin: content.openGuestLogin,
      loadGuestPlaces: content.loadGuestPlaces,
      loadGuestActivities: content.loadGuestActivities,
      drawGuestPlace: content.drawGuestPlace,
    },
  });
}

export function renderAppView(options: AppViewOptions) {
  const {
    route,
    sessionReady,
    isIdentityRoute,
    isGuestHome,
    narrow,
    mobileGuest,
    session,
    cityName,
    currentCityId,
    now,
    currentActivityId,
    currentPlaceId,
    accountNickname,
    accountInitial,
    networkOnline,
    dragX,
    narrowSwipeHandlers,
    narrowPanActivation,
    auth,
    navigation,
    catalog,
    appearance,
    discover,
    places,
    activityForm,
    me,
    messaging,
    confirm,
    navigationStore,
    sharing,
    posterExportHost,
    mapLauncherHost,
    trips,
    guest,
  } = options;

  const protectedContent = (kind: "trips" | "messages" | "me", heading?: string): ViewElement => {
    if (session() === null) {
      if (mobileGuest() && route().name === kind) {
        return (
          <GuestTabPrompt
            kind={kind}
            cityName={cityName}
            onLogin={() => guest.openGuestLogin("sign-in")}
            onDiscover={() => navigation.pressTab("discover")}
            onOpenCityDialog={kind === "me" ? meScreenProps.onOpenCityDialog : undefined}
            onOpenSettings={
              kind === "me" ? () => navigation.navigate({ name: "appearance" }) : undefined
            }
            onOpenAbout={kind === "me" ? () => navigation.navigate({ name: "about" }) : undefined}
          />
        );
      }
      const title =
        heading ?? (kind === "trips" ? "我的行程" : kind === "messages" ? "消息" : "我的");
      return (
        <View class="gap-3 rounded-(--radius-card) border border-border bg-card p-5 shadow-card">
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {title}
          </Text>
          <Text class="text-base text-muted-foreground">登录之后，这里就能看啦。</Text>
          <View
            testID="require-login"
            role="button"
            onPress={() =>
              navigation.navigate({ name: "login", next: routeToPath(route()), mode: "sign-in" })
            }
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">登录</Text>
          </View>
        </View>
      );
    }
    if (kind === "messages") return messagesListContent(messagesScreenProps);
    if (kind === "trips") {
      return (
        <TripsScreen
          trips={trips}
          narrow={narrow}
          onNewActivity={() => navigation.navigate({ name: "publish" })}
          onOpenDiscover={() =>
            navigation.navigate({
              name: "discover",
              cityId: currentCityId(),
              type: null,
              tagIds: [],
            })
          }
          onPressActivity={(id) => navigation.navigate({ name: "activity", id })}
          onOpenConversation={(conversationId) =>
            navigation.navigate({ name: "conversation", id: conversationId })
          }
          onEditActivity={(id) => navigation.navigate({ name: "activity_edit", id })}
          now={now}
        />
      );
    }
    return meContent(meScreenProps);
  };

  const messagesScreenProps: MessagesScreenProps = {
    navigation: { route, narrow, navigate: navigation.navigate, goBack: navigation.goBack },
    identity: { session, currentCityId, accountNickname, activityCache: options.activityCache },
    messaging,
  };

  const draftAccessors: DraftAccessors = {
    title: activityForm.draftTitle,
    setTitle: (value) => activityForm.draftTitle.set(value),
    locationLabel: activityForm.draftLocationLabel,
    locationsError: activityForm.publishLocationsError,
    startDate: activityForm.draftStartDate,
    setStartDate: (value) => activityForm.draftStartDate.set(value),
    startTime: activityForm.draftStartTime,
    setStartTime: (value) => activityForm.draftStartTime.set(value),
    endDate: activityForm.draftEndDate,
    setEndDate: (value) => activityForm.draftEndDate.set(value),
    endTime: activityForm.draftEndTime,
    setEndTime: (value) => activityForm.draftEndTime.set(value),
    capacity: activityForm.draftCapacity,
    setCapacity: (value) => activityForm.draftCapacity.set(value),
    type: activityForm.draftType,
    setType: (value) => activityForm.draftType.set(value),
    tags: catalog.tags,
    tagIds: activityForm.draftTagIds,
    toggleTag: activityForm.toggleDraftTag,
    multiStop: activityForm.draftMultiStop,
    setMultiStop: (value) => activityForm.draftMultiStop.set(value),
    description: activityForm.draftDescription,
    setDescription: (value) => activityForm.draftDescription.set(value),
    onOpenLocationPicker: activityForm.openLocationPicker,
  };

  const meScreenProps: MeScreenProps = {
    store: me.store,
    session,
    narrow,
    accountNickname,
    accountInitial,
    cityName,
    avatarDefaultUrl: (seed) => defaultAvatarUrl(apiOrigin(), seed),
    appearanceMode: () => appearance.store.appearancePref().mode,
    onSelectAppearanceMode: appearance.store.setModePreference,
    navigate: navigation.navigate,
    onOpenProfileEdit: me.openProfileEdit,
    onOpenCityDialog: me.openCityDialog,
    onRequestSignOut: me.requestSignOut,
    onSendEmailVerification: me.sendEmailVerification,
    onLoadMe: me.loadMe,
    onPickProfileAvatar: me.pickProfileAvatar,
    onResetProfileAvatar: me.resetProfileAvatar,
    onRollProfileAvatar: me.rollProfileAvatar,
    onRequestCloseProfileEdit: me.requestCloseProfileEdit,
    onSaveProfile: me.saveProfile,
  };

  const dialogsProps: DialogsScreenProps = {
    profile: { meScreenProps, profileEditing: me.profileEditing },
    catalog: {
      tags: catalog.tags,
      cityDialogOpen: catalog.cityDialogOpen,
      cityDraft: catalog.cityDraft,
      cities: catalog.cities,
      citiesError: catalog.citiesError,
      citiesLoaded: catalog.citiesLoaded,
      currentCityId,
      onApplyCity: catalog.applyCity,
    },
    discover: {
      store: discover.store,
      filterState: discover.store.filterState,
      onCloseTagSheet: discover.store.closeTagSheet,
      onToggleTagSheetDraft: discover.store.toggleTagSheetDraft,
      onConfirmTagSheet: discover.store.confirmTagSheet,
    },
    places: {
      store: places.store,
      onClosePlaceTagSheet: places.store.closeTagSheetConfigured,
      onTogglePlaceTagSheetDraft: places.store.toggleTagDraft,
      onConfirmPlaceTagSheet: places.store.confirmTagSheetConfigured,
    },
    activity: {
      locationDialogOpen: activityForm.locationDialogOpen,
      locationDraft: activityForm.locationDraft,
      publishLocations: activityForm.publishLocations,
      publishLocationsLoading: activityForm.publishLocationsLoading,
      publishLocationsError: activityForm.publishLocationsError,
      onApplyLocationPicker: activityForm.applyLocationPicker,
      confirm,
    },
    navigation: navigationStore,
    sharing,
    posterExportHost,
    messaging,
  };

  const pageContentProps: PageContentScreenProps = {
    common: {
      route,
      narrow,
      mobileGuest,
      session,
      cityName,
      currentCityId,
      now,
      currentActivityId,
      currentPlaceId,
      goBack: navigation.goBack,
      navigate: navigation.navigate,
      protectedContent,
    },
    catalog: { tags: catalog.tags },
    appearance: {
      typePulse: appearance.typePulse,
      effectiveScheme: appearance.effectiveScheme,
      appearancePref: appearance.appearancePref,
      appearanceSyncError: appearance.appearanceSyncError,
      setModePreference: appearance.setModePreference,
    },
    messagesScreenProps,
    meScreenProps,
    mapLauncher: mapLauncherHost,
    notices: messaging,
    discover: {
      store: discover.store,
      filterState: discover.store.filterState,
      applyFilters: discover.store.applyFilters,
      pressType: discover.store.pressType,
      addTag: discover.store.addTag,
      removeTag: discover.store.removeTag,
      openTagSheet: discover.store.openTagSheet,
    },
    places: {
      store: places.store,
      filterState: places.store.getFilterState,
      desktop: places.desktop,
      selectPlace: places.selectPlace,
      searchFocused: places.searchFocused,
      changeSearch: places.changeSearch,
      commitSearch: places.commitSearch,
      clearSearch: places.clearSearch,
      pressType: places.pressType,
      toggleOpenOnly: places.toggleOpenOnly,
      clearFilters: places.clearFilters,
      addTag: places.addTag,
      removeTag: places.removeTag,
      openTagSheet: places.openTagSheet,
    },
    activity: {
      discoverRouteForBack: discover.discoverRouteForBack,
      placesRouteForBack: discover.placesRouteForBack,
      detail: discover.store.detail,
      loading: discover.store.detailLoading,
      loadError: discover.store.detailError,
      busy: discover.store.busy,
      pendingKind: discover.store.pendingKind,
      actionError: discover.store.actionError,
      notice: discover.store.notice,
      members: discover.store.members,
      membersLoading: discover.store.membersLoading,
      membersError: discover.store.membersError,
      memberTipId: discover.memberTipId,
      loadActivity: discover.loadActivity,
      loadMembers: discover.loadMembers,
      openShare: discover.openShare,
      join: discover.join,
      openConfirm: discover.openConfirm,
      openPlaceShare: discover.openPlaceShare,
    },
    publish: {
      draftAccessors,
      currentDraft: activityForm.currentDraft,
      publishStep: activityForm.publishStep,
      publishBusy: activityForm.publishBusy,
      publishError: activityForm.publishError,
      publishResult: activityForm.publishResult,
      nextPublishStep: activityForm.nextPublishStep,
      submitPublish: activityForm.submitPublish,
    },
    edit: {
      editId: activityForm.editId,
      editOriginal: activityForm.editOriginal,
      editLoading: activityForm.editLoading,
      editLoadError: activityForm.editLoadError,
      editStep: activityForm.editStep,
      editBusy: activityForm.editBusy,
      editError: activityForm.editError,
      editErrorReload: activityForm.editErrorReload,
      editKeyLocked: activityForm.editKeyLocked,
      nextEditStep: activityForm.nextEditStep,
      submitEdit: activityForm.submitEdit,
      reloadEdit: activityForm.reloadEdit,
    },
  };

  const shellProps: ShellScreenProps = {
    ui: {
      route,
      narrow,
      mobileGuest,
      cityName,
      openCityDialog: me.openCityDialog,
      navigate: navigation.navigate,
      goBack: navigation.goBack,
      goHome: navigation.goHome,
      publicPathForLogin: navigation.publicPathForLogin,
      accountNickname,
      accountInitial,
    },
    identity: { session, me: me.store },
    layout: {
      networkOnline,
      profileEditing: me.profileEditing,
      profileNotice: me.store.notice,
      narrowSwipeHandlers,
      narrowPanActivation,
      dragX,
      selectedTab: () => {
        const current = route();
        if (current.name === "discover" || current.name === "activity") return "discover";
        if (current.name === "places" || current.name === "place") return "places";
        if (
          current.name === "trips" ||
          current.name === "publish" ||
          current.name === "activity_edit"
        )
          return "trips";
        if (
          current.name === "messages" ||
          current.name === "conversation" ||
          current.name === "notices" ||
          current.name === "notice"
        )
          return "messages";
        if (current.name === "ask_host") return "discover";
        return "me";
      },
      pressTab: navigation.pressTab,
      unread: messaging.unread,
    },
    appearance: {
      store: appearance.store,
    },
    slots: {
      pageContent: () => pageContent(pageContentProps),
      renderDialogs: () => renderDialogs(dialogsProps),
      profileEditPage: () => profileEditPage(meScreenProps),
    },
    guest: {
      store: guest.store,
      guestCityName: guest.guestCityName,
      guestDrawnPlace: guest.guestDrawnPlace,
      onOpenGuestLogin: guest.openGuestLogin,
      onLoadGuestPlaces: guest.loadGuestPlaces,
      onLoadGuestActivities: guest.loadGuestActivities,
      onDrawGuestPlace: guest.drawGuestPlace,
    },
  };

  return (
    <View class="flex-1 bg-background">
      <If when={route().name === "login"}>
        <View
          testID="login-swipe-surface"
          class="flex-1 overflow-hidden"
          panActivation={narrowPanActivation()}
          {...narrowSwipeHandlers}
        >
          <View testID="login-swipe-content" class="flex-1" style={{ translate: dragX }}>
            <LoginScreen
              route={route}
              cityName={cityName}
              email={auth.email}
              password={auth.password}
              loginMode={auth.loginMode}
              loginError={auth.loginError}
              loginBusy={auth.loginBusy}
              loginSummary={auth.loginSummary}
              onSubmitLogin={() => void auth.submitLogin()}
              onBackToActivity={(nextPath) =>
                navigation.navigate(navigation.loginBackTarget(nextPath))
              }
            />
          </View>
        </View>
      </If>
      <If when={route().name === "verify_email"}>
        <VerifyEmailScreen
          phase={auth.verifyPhase}
          route={route}
          onGoLogin={navigation.goToLogin}
          onRetryVerify={(token) => void auth.runVerifyEmail(token)}
        />
      </If>
      <If when={route().name === "reset_password"}>
        <ResetPasswordScreen
          phase={auth.resetPhase}
          resetPasswordValue={auth.resetPasswordValue}
          resetConfirmValue={auth.resetConfirmValue}
          resetBusy={auth.resetBusy}
          resetError={auth.resetError}
          onGoLogin={navigation.goToLogin}
          onSubmitReset={() => void auth.submitResetPassword()}
        />
      </If>
      <If when={!isIdentityRoute(route()) && !sessionReady()}>
        {renderSessionStartup(shellProps)}
      </If>
      <If when={isGuestHome()}>{renderGuestHome(shellProps)}</If>
      <If when={route().name === "about" && sessionReady()}>{renderAboutPage(shellProps)}</If>
      <If
        when={
          sessionReady() && !isIdentityRoute(route()) && route().name !== "about" && !isGuestHome()
        }
      >
        {renderShell(shellProps)}
      </If>
    </View>
  );
}
