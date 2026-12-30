import { Scroll, Text, View } from "nsh";
import { ActivityDetailContent } from "./ActivityDetailScreen";
import { AppearancePage } from "../appearance/AppearancePage";
import type { DraftError } from "../core/activity-form";
import type { ActivityDraft } from "../core/activity-form";
import type {
  AppearanceMode,
  AppearancePreference,
  AppearanceThemeId,
  ResolvedAppearance,
} from "../appearance/appearance";
import type { WebSession } from "../app/api";
import { ACTION_COPY } from "../core/messages";
import type { PlaceFilterState } from "../places/place-filters";
import type { Route, RouteInput } from "../navigation/routes";
import type {
  ActivityDetail,
  ActivityMember,
  ActivityPublic,
  LocationPublic,
  Notice,
  Tag,
} from "../core/types";
import type { DiscoverStore, MessagingStore, PlacesStore } from "../stores";
import type { ConfirmDialog } from "./DialogsScreen";
import { DiscoverList } from "./DiscoverScreen";
import { EditScreen, PublishScreen, type DraftAccessors } from "./PublishEditScreen";
import type { MeScreenProps } from "./MeScreen";
import { meContent } from "./MeScreen";
import type { MessagesScreenProps } from "./MessagesScreen";
import {
  askHostContent,
  conversationContent,
  messagesGuideContent,
  messagesListContent,
} from "./MessagesScreen";
import { NoticeDetail, NoticesList } from "./NoticesScreen";
import { PlaceDetail, PlacesList } from "./PlacesScreen";
import type { Accessor, SignalBox } from "./access";
import type { MapLauncherHost } from "../places/map-launcher";
import { screenSnowCap, type SnowDecorationProps } from "./decorations";

type ViewElement = ReturnType<typeof View>;

interface PageContentScreenWiring extends SnowDecorationProps {
  route: Accessor<Route>;
  narrow: Accessor<boolean>;
  mobileGuest: Accessor<boolean>;
  session: Accessor<WebSession["user"] | null>;
  cityName: Accessor<string>;
  currentCityId: Accessor<string | null>;
  now: () => number;
  currentActivityId: Accessor<string | null>;
  currentPlaceId: Accessor<string | null>;
  goBack: (fallback: Route) => void;
  navigate: (input: RouteInput) => void;
  protectedContent: (kind: "trips" | "messages" | "me", heading?: string) => ViewElement;
  draftAccessors: DraftAccessors;
  messagesScreenProps: MessagesScreenProps;
  meScreenProps: MeScreenProps;
  tags: Accessor<Tag[]>;
  typePulse: ReturnType<typeof import("nsh").createAnimatedValue>;
  effectiveScheme: Accessor<"light" | "dark">;
  appearanceResolved: Accessor<ResolvedAppearance>;
  appearancePref: Accessor<AppearancePreference>;
  appearanceSyncError: Accessor<string | null>;
  setFestiveDecorations: (enabled: boolean) => void;
  setThemePreference: (theme: AppearanceThemeId) => void;
  setModePreference: (mode: AppearanceMode) => void;
  notices: Accessor<Notice[]>;
  noticesFilter: SignalBox<"all" | "unread">;
  noticesUnreadCount: Accessor<number>;
  noticesReadAllDone: Accessor<boolean>;
  noticesLoading: Accessor<boolean>;
  noticesError: Accessor<string | null>;
  noticesCursor: Accessor<string | null>;
  noticesLoadingMore: Accessor<boolean>;
  noticeDetail: Accessor<Notice | null>;
  noticeActivity: Accessor<ActivityDetail | null>;
  noticeLoading: Accessor<boolean>;
  noticeError: Accessor<string | null>;
  readAllNotices: () => Promise<void>;
  loadNotices: (reset: boolean) => Promise<void>;
  markNoticeReadById: (item: Notice) => Promise<void>;
  discoverItems: Accessor<ActivityPublic[]>;
  discoverCursor: Accessor<string | null>;
  discoverLoading: Accessor<boolean>;
  discoverLoadingMore: Accessor<boolean>;
  discoverError: Accessor<string | null>;
  selectedActivityId: Accessor<string | null>;
  discoverFilterState: () => { type: string | null; tagIds: string[] };
  loadDiscover: (reset: boolean, cityOverride?: string | null) => Promise<void>;
  selectActivity: (id: string) => void;
  applyDiscoverFilters: (type: string | null, tagIds: string[]) => void;
  pressDiscoverType: (value: string) => void;
  addDiscoverTag: (id: string) => void;
  removeDiscoverTag: (id: string) => void;
  openTagSheet: () => void;
  placesItems: Accessor<LocationPublic[]>;
  placesCursor: Accessor<string | null>;
  placesLoading: Accessor<boolean>;
  placesLoadingMore: Accessor<boolean>;
  placesError: Accessor<string | null>;
  placesFilterState: () => PlaceFilterState;
  desktopPlaces: Accessor<boolean>;
  selectedPlaceId: SignalBox<string | null>;
  placesSearchFocused: SignalBox<boolean>;
  placesSearchInput: Accessor<string>;
  changePlacesSearch: (value: string) => void;
  commitPlacesSearch: (raw: string) => void;
  clearPlacesSearch: () => void;
  pressPlaceType: (value: string) => void;
  togglePlacesOpenOnly: () => void;
  clearPlaceFilters: () => void;
  addPlaceTag: (id: string) => void;
  removePlaceTag: (id: string) => void;
  openPlaceTagSheet: () => void;
  loadPlaces: (reset: boolean, cityOverride?: string | null) => Promise<void>;
  selectPlace: (id: string) => void;
  placeDetail: Accessor<LocationPublic | null>;
  placeLoading: Accessor<boolean>;
  placeError: Accessor<string | null>;
  placeActivities: Accessor<ActivityPublic[]>;
  placeActivitiesCursor: Accessor<string | null>;
  placeActivitiesLoading: Accessor<boolean>;
  placeActivitiesError: Accessor<string | null>;
  discoverRouteForBack: () => Route;
  placesRouteForBack: () => Route;
  detail: Accessor<ActivityDetail | null>;
  loading: Accessor<boolean>;
  loadError: Accessor<string | null>;
  busy: Accessor<boolean>;
  pendingKind: Accessor<string | null>;
  actionError: Accessor<string | null>;
  notice: Accessor<string | null>;
  members: Accessor<ActivityMember[]>;
  membersLoading: Accessor<boolean>;
  membersError: Accessor<string | null>;
  memberTipId: SignalBox<string | null>;
  loadActivity: (id: string) => Promise<void>;
  loadMembers: (id: string) => Promise<void>;
  openShare: () => void;
  join: () => Promise<void>;
  openConfirm: (dialog: ConfirmDialog) => void;
  openPlaceShare: () => void;
  loadPlace: (id: string) => Promise<void>;
  loadPlaceActivities: (id: string, reset: boolean) => Promise<void>;
  currentDraft: () => ActivityDraft;
  publishStep: SignalBox<"form" | "review" | "done">;
  publishBusy: Accessor<boolean>;
  publishError: SignalBox<DraftError | null>;
  publishResult: Accessor<ActivityDetail | null>;
  nextPublishStep: () => void;
  submitPublish: () => Promise<void>;
  editId: Accessor<string | null>;
  editOriginal: Accessor<ActivityDetail | null>;
  editLoading: Accessor<boolean>;
  editLoadError: Accessor<string | null>;
  editStep: SignalBox<"form" | "review">;
  editBusy: Accessor<boolean>;
  editError: SignalBox<DraftError | null>;
  editErrorReload: SignalBox<boolean>;
  editKeyLocked: () => boolean;
  nextEditStep: () => void;
  submitEdit: () => Promise<void>;
  reloadEdit: () => Promise<void>;
}

export interface PageContentScreenProps extends SnowDecorationProps {
  common: Pick<
    PageContentScreenWiring,
    | "route"
    | "narrow"
    | "mobileGuest"
    | "session"
    | "cityName"
    | "currentCityId"
    | "currentActivityId"
    | "currentPlaceId"
    | "goBack"
    | "navigate"
    | "protectedContent"
    | "now"
  >;
  catalog: Pick<PageContentScreenWiring, "tags">;
  appearance: Pick<
    PageContentScreenWiring,
    | "typePulse"
    | "effectiveScheme"
    | "appearanceResolved"
    | "appearancePref"
    | "appearanceSyncError"
    | "setFestiveDecorations"
    | "setThemePreference"
    | "setModePreference"
  >;
  messagesScreenProps: MessagesScreenProps;
  meScreenProps: MeScreenProps;
  mapLauncher?: MapLauncherHost | null;
  notices: MessagingStore;
  discover: {
    store: DiscoverStore;
    filterState: () => { type: string | null; tagIds: string[] };
    applyFilters: (type: string | null, tagIds: string[]) => void;
    pressType: (value: string | null) => void;
    addTag: (id: string) => void;
    removeTag: (id: string) => void;
    openTagSheet: () => void;
  };
  places: {
    store: PlacesStore;
    filterState: () => PlaceFilterState;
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
  activity: Pick<
    PageContentScreenWiring,
    | "discoverRouteForBack"
    | "placesRouteForBack"
    | "detail"
    | "loading"
    | "loadError"
    | "busy"
    | "pendingKind"
    | "actionError"
    | "notice"
    | "members"
    | "membersLoading"
    | "membersError"
    | "memberTipId"
    | "loadActivity"
    | "loadMembers"
    | "openShare"
    | "join"
    | "openConfirm"
    | "openPlaceShare"
  >;
  publish: Pick<
    PageContentScreenWiring,
    | "draftAccessors"
    | "currentDraft"
    | "publishStep"
    | "publishBusy"
    | "publishError"
    | "publishResult"
    | "nextPublishStep"
    | "submitPublish"
  >;
  edit: Pick<
    PageContentScreenWiring,
    | "editId"
    | "editOriginal"
    | "editLoading"
    | "editLoadError"
    | "editStep"
    | "editBusy"
    | "editError"
    | "editErrorReload"
    | "editKeyLocked"
    | "nextEditStep"
    | "submitEdit"
    | "reloadEdit"
  >;
}

export function pageContent(props: PageContentScreenProps) {
  const {
    common,
    catalog,
    appearance,
    notices: noticesStore,
    discover,
    places,
    activity,
    publish,
    edit,
  } = props;
  const route = () => common.route();
  const narrow = () => common.narrow();
  const session = () => common.session();
  const cityName = () => common.cityName();
  const currentCityId = () => common.currentCityId();
  const currentActivityId = () => common.currentActivityId();
  const currentPlaceId = () => common.currentPlaceId();
  const goBack = (fallback: Route) => common.goBack(fallback);
  const navigate = common.navigate;
  const protectedContent = (kind: "trips" | "messages" | "me", heading?: string) =>
    common.protectedContent(kind, heading);
  const now = common.now;
  const draftAccessors = publish.draftAccessors;
  const messagesScreenProps = props.messagesScreenProps;
  const meScreenProps = props.meScreenProps;
  const tags = () => catalog.tags();
  const typePulse = appearance.typePulse;
  const effectiveScheme = () => appearance.effectiveScheme();
  const appearanceResolved = () => appearance.appearanceResolved();
  const appearancePref = () => appearance.appearancePref();
  const appearanceSyncError = () => appearance.appearanceSyncError();
  const setFestiveDecorations = (enabled: boolean) => appearance.setFestiveDecorations(enabled);
  const setThemePreference = (theme: AppearanceThemeId) => appearance.setThemePreference(theme);
  const setModePreference = (mode: AppearanceMode) => appearance.setModePreference(mode);
  const notices = () => noticesStore.notices();
  const noticesFilter = noticesStore.noticesFilter;
  const noticesUnreadCount = () => noticesStore.noticesUnreadCount();
  const noticesReadAllDone = () => noticesStore.noticesReadAllDone();
  const noticesLoading = () => noticesStore.noticesLoading();
  const noticesError = () => noticesStore.noticesError();
  const noticesCursor = () => noticesStore.noticesCursor();
  const noticesLoadingMore = () => noticesStore.noticesLoadingMore();
  const noticeDetail = () => noticesStore.noticeDetail();
  const noticeActivity = () => noticesStore.noticeActivity();
  const noticeLoading = () => noticesStore.noticeLoading();
  const noticeError = () => noticesStore.noticeError();
  const readAllNotices = () => noticesStore.readAllNotices();
  const loadNotices = (reset: boolean) =>
    reset ? noticesStore.loadNotices(true) : noticesStore.loadNotices(false);
  const markNoticeReadById = (item: Notice) => noticesStore.markNoticeReadById(item);
  const discoverStore = discover.store;
  const discoverItems = () => discoverStore.items();
  const discoverCursor = () => discoverStore.cursor();
  const discoverLoading = () => discoverStore.loading();
  const discoverLoadingMore = () => discoverStore.loadingMore();
  const discoverError = () => discoverStore.error();
  const selectedActivityId = () => discoverStore.selectedActivityId();
  const discoverFilterState = discover.filterState;
  const loadDiscover = (reset: boolean) =>
    reset ? discoverStore.reload() : discoverStore.loadMore();
  const selectActivity = (id: string) => discoverStore.selectActivity(id);
  const applyDiscoverFilters = discover.applyFilters;
  const pressDiscoverType = discover.pressType;
  const addDiscoverTag = discover.addTag;
  const removeDiscoverTag = discover.removeTag;
  const openTagSheet = discover.openTagSheet;
  const placesStore = places.store;
  const placesItems = () => placesStore.items();
  const placesCursor = () => placesStore.cursor();
  const placesLoading = () => placesStore.loading();
  const placesLoadingMore = () => placesStore.loadingMore();
  const placesError = () => placesStore.error();
  const placesFilterState = places.filterState;
  const selectedPlaceId = placesStore.selectedPlaceId;
  const placesSearchFocused = places.searchFocused;
  const placesSearchInput = () => placesStore.searchInput();
  const changePlacesSearch = places.changeSearch;
  const commitPlacesSearch = places.commitSearch;
  const clearPlacesSearch = places.clearSearch;
  const pressPlaceType = places.pressType;
  const togglePlacesOpenOnly = places.toggleOpenOnly;
  const clearPlaceFilters = places.clearFilters;
  const addPlaceTag = places.addTag;
  const removePlaceTag = places.removeTag;
  const openPlaceTagSheet = places.openTagSheet;
  const loadPlaces = (reset: boolean) => (reset ? placesStore.reload() : placesStore.loadMore());
  const selectPlace = places.selectPlace;
  const placeDetail = () => placesStore.detail();
  const placeLoading = () => placesStore.detailLoading();
  const placeError = () => placesStore.detailError();
  const placeActivities = () => placesStore.activities();
  const placeActivitiesCursor = () => placesStore.activitiesCursor();
  const placeActivitiesLoading = () => placesStore.activitiesLoading();
  const placeActivitiesError = () => placesStore.activitiesError();
  const discoverRouteForBack = () => activity.discoverRouteForBack();
  const placesRouteForBack = () => activity.placesRouteForBack();
  const detail = () => activity.detail();
  const loading = () => activity.loading();
  const loadError = () => activity.loadError();
  const busy = () => activity.busy();
  const pendingKind = () => activity.pendingKind();
  const actionError = () => activity.actionError();
  const notice = () => activity.notice();
  const members = () => activity.members();
  const membersLoading = () => activity.membersLoading();
  const membersError = () => activity.membersError();
  const memberTipId = activity.memberTipId;
  const loadActivity = (id: string) => activity.loadActivity(id);
  const loadMembers = (id: string) => activity.loadMembers(id);
  const openShare = () => activity.openShare();
  const join = () => activity.join();
  const openConfirm = (dialog: ConfirmDialog) => activity.openConfirm(dialog);
  const openPlaceShare = () => activity.openPlaceShare();
  const loadPlace = (id: string) => placesStore.loadPlace(id);
  const loadPlaceActivities = (id: string, reset: boolean) =>
    placesStore.loadPlaceActivities(id, reset);
  const currentDraft = () => publish.currentDraft();
  const publishStep = publish.publishStep;
  const publishBusy = () => publish.publishBusy();
  const publishError = publish.publishError;
  const publishResult = () => publish.publishResult();
  const nextPublishStep = () => publish.nextPublishStep();
  const submitPublish = () => publish.submitPublish();
  const editId = () => edit.editId();
  const editOriginal = () => edit.editOriginal();
  const editLoading = () => edit.editLoading();
  const editLoadError = () => edit.editLoadError();
  const editStep = edit.editStep;
  const editBusy = () => edit.editBusy();
  const editError = edit.editError;
  const editErrorReload = edit.editErrorReload;
  const editKeyLocked = () => edit.editKeyLocked();
  const nextEditStep = () => edit.nextEditStep();
  const submitEdit = () => edit.submitEdit();
  const reloadEdit = () => edit.reloadEdit();
  const snowCap = (testID: string, thickness = 9, mounds: 2 | 3 | 4 = 2) =>
    screenSnowCap(props.hasDecoration, testID, thickness, mounds);

  const cur = route();
  const noticesListView = (
    <NoticesList
      notices={notices}
      noticesFilter={noticesFilter}
      setNoticesFilter={(filter) => noticesFilter.set(filter)}
      noticesUnreadCount={noticesUnreadCount}
      noticesReadAllDone={noticesReadAllDone}
      noticesLoading={noticesLoading}
      noticesError={noticesError}
      noticesCursor={noticesCursor}
      noticesLoadingMore={noticesLoadingMore}
      onBack={() => goBack({ name: "messages" })}
      onReadAll={() => {
        void readAllNotices();
      }}
      onRetry={() => {
        void loadNotices(true);
      }}
      onLoadMore={() => {
        void loadNotices(false);
      }}
      onOpenNotice={(id) => navigate({ name: "notice", id })}
    />
  );
  const noticeDetailView = (
    <NoticeDetail
      narrow={narrow}
      noticeDetail={noticeDetail}
      noticeActivity={noticeActivity}
      noticeLoading={noticeLoading}
      noticeError={noticeError}
      now={now}
      onBack={() => goBack({ name: "notices" })}
      onMarkRead={(item) => {
        void markNoticeReadById(item);
      }}
      onOpenActivity={(id) => navigate({ name: "activity", id })}
    />
  );
  const discoverListView = (
    <DiscoverList
      cityName={cityName}
      items={discoverItems}
      loading={discoverLoading}
      error={discoverError}
      cursor={discoverCursor}
      loadingMore={discoverLoadingMore}
      selectedId={selectedActivityId}
      tags={tags}
      filterState={discoverFilterState}
      typePulse={typePulse}
      decorations={() => appearanceResolved().decorations}
      onRetry={() => {
        void loadDiscover(true);
      }}
      onLoadMore={() => {
        void loadDiscover(false);
      }}
      onPressActivity={(id) => {
        if (narrow()) {
          navigate({ name: "activity", id });
        } else {
          selectActivity(id);
        }
      }}
      onClearFilters={() => applyDiscoverFilters(null, [])}
      onPressType={pressDiscoverType}
      onAddTag={addDiscoverTag}
      onRemoveTag={removeDiscoverTag}
      onOpenTagSheet={openTagSheet}
    />
  );
  const placesListView = (
    <PlacesList
      cityName={cityName}
      items={placesItems}
      loading={placesLoading}
      error={placesError}
      cursor={placesCursor}
      loadingMore={placesLoadingMore}
      filterState={placesFilterState}
      selectedId={selectedPlaceId}
      compact={places.desktop}
      tags={tags}
      decorations={() => appearanceResolved().decorations}
      searchFocused={placesSearchFocused}
      searchInput={placesSearchInput}
      typePulse={typePulse}
      onSearchFocus={() => placesSearchFocused.set(true)}
      onSearchBlur={() => placesSearchFocused.set(false)}
      onChangeSearch={changePlacesSearch}
      onSubmitSearch={() => commitPlacesSearch(placesSearchInput())}
      onClearSearch={clearPlacesSearch}
      onPressType={pressPlaceType}
      onToggleOpenOnly={togglePlacesOpenOnly}
      onClearFilters={clearPlaceFilters}
      onAddTag={addPlaceTag}
      onRemoveTag={removePlaceTag}
      onOpenTagSheet={openPlaceTagSheet}
      onRetry={() => {
        void loadPlaces(true);
      }}
      onLoadMore={() => {
        void loadPlaces(false);
      }}
      onPressPlace={(id) => {
        if (route().name === "places" && !narrow()) {
          selectPlace(id);
        } else {
          navigate({ name: "place", id });
        }
      }}
    />
  );

  const activityDetailView = (
    <ActivityDetailContent
      narrowGuest={common.mobileGuest}
      showBack={() => route().name === "activity"}
      detail={detail}
      loading={loading}
      loadError={loadError}
      busy={busy}
      pendingKind={pendingKind}
      actionError={actionError}
      notice={notice}
      members={members}
      membersLoading={membersLoading}
      membersError={membersError}
      memberTipId={memberTipId}
      currentCityId={currentCityId}
      now={now}
      navigate={navigate}
      onBack={() => goBack(discoverRouteForBack())}
      onRetry={() => {
        const id = currentActivityId();
        if (id !== null) void loadActivity(id);
      }}
      onRetryMembers={() => {
        const id = detail()?.id;
        if (id) void loadMembers(id);
      }}
      onShare={openShare}
      onJoin={() => {
        void join();
      }}
      onConfirmActivity={() => openConfirm({ kind: "confirm" })}
      onCancelActivity={() => openConfirm({ kind: "cancel" })}
      onLeave={() => openConfirm({ kind: "leave" })}
      onRemoveMember={(userId, nickname) => openConfirm({ kind: "remove", userId, nickname })}
      onSetMemberTip={(userId) => memberTipId.set(userId)}
    />
  );
  const placeDetailView = (
    <PlaceDetail
      narrowGuest={common.mobileGuest}
      showBack={() => route().name === "place"}
      split={() => route().name === "places" && places.desktop()}
      notice={notice}
      loading={placeLoading}
      error={placeError}
      place={placeDetail}
      activities={placeActivities}
      activitiesCursor={placeActivitiesCursor}
      activitiesLoading={placeActivitiesLoading}
      activitiesError={placeActivitiesError}
      narrow={narrow}
      onBack={() => goBack(placesRouteForBack())}
      onShare={openPlaceShare}
      onRetryPlace={() => {
        const id = currentPlaceId();
        if (id !== null) void loadPlace(id);
      }}
      onRetryActivities={() => {
        const id = currentPlaceId();
        if (id !== null) void loadPlaceActivities(id, true);
      }}
      onSeePlaces={() => {
        selectedPlaceId.set(null);
        navigate({ name: "places", cityId: currentCityId() });
      }}
      onSeeAll={() =>
        navigate({
          name: "discover",
          cityId: currentCityId(),
          type: null,
          tagIds: [],
        })
      }
      onLoadMoreActivities={() => {
        const id = currentPlaceId();
        if (id !== null && !placeActivitiesLoading()) {
          void loadPlaceActivities(id, false);
        }
      }}
      onPressActivity={(id) => navigate({ name: "activity", id })}
      effectiveScheme={effectiveScheme}
      mapLauncher={props.mapLauncher ?? null}
    />
  );
  if (cur.name === "discover") {
    if (!narrow()) {
      return (
        <View testID="discover-split" class="flex-1 flex-row">
          <View
            testID="discover-list-pane"
            class="w-[380px] border-r border-border"
            style={{ position: "relative" }}
          >
            {snowCap("festive-snow-cap-discover-list", 8, 2)}
            <Scroll testID="discover-list-scroll" class="flex-1" contentClass="p-5">
              <View class="w-full gap-4">{discoverListView}</View>
            </Scroll>
          </View>
          <View testID="discover-detail-pane" class="flex-1" style={{ position: "relative" }}>
            {snowCap("festive-snow-cap-discover-detail", 8, 2)}
            <Scroll testID="discover-detail-scroll" class="flex-1" contentClass="p-5">
              <View class="w-full max-w-[560px] self-center gap-4">
                <If when={selectedActivityId() === null}>
                  <View
                    testID="discover-guide"
                    class="gap-2 rounded-(--radius-card) border border-border bg-card p-5 shadow-card"
                  >
                    <Text class="text-lg font-bold text-foreground">
                      {ACTION_COPY.discoverGuideTitle}
                    </Text>
                    <Text class="text-sm text-muted-foreground">
                      {ACTION_COPY.discoverGuideBody}
                    </Text>
                  </View>
                </If>
                <If when={selectedActivityId() !== null}>
                  <View class="gap-4">{activityDetailView}</View>
                </If>
              </View>
            </Scroll>
          </View>
        </View>
      );
    }
    return (
      <Scroll testID="discover-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[640px] self-center gap-4">{discoverListView}</View>
      </Scroll>
    );
  }
  if (cur.name === "places") {
    if (!narrow()) {
      return (
        <View testID="places-split" class="flex-1 flex-row">
          <View
            testID="places-list-pane"
            class={
              places.desktop()
                ? "w-[420px] border-r border-border"
                : "w-[380px] border-r border-border"
            }
            style={{ position: "relative" }}
          >
            {snowCap("festive-snow-cap-places-list", 8, 2)}
            <Scroll
              testID="places-list-scroll"
              class="flex-1"
              contentClass={places.desktop() ? "p-3" : "p-5"}
            >
              <View class="w-full gap-4">{placesListView}</View>
            </Scroll>
          </View>
          <View testID="places-detail-pane" class="flex-1" style={{ position: "relative" }}>
            {snowCap("festive-snow-cap-places-detail", 8, 2)}
            <Scroll testID="places-detail-scroll" class="flex-1" contentClass="p-5">
              <View
                class={
                  places.desktop()
                    ? "w-full max-w-[720px] self-center gap-4"
                    : "w-full max-w-[560px] self-center gap-4"
                }
              >
                <If when={selectedPlaceId() === null}>
                  <View
                    testID="places-guide"
                    class="gap-2 rounded-(--radius-card) border border-border bg-card p-5 shadow-card"
                  >
                    <Text class="text-lg font-bold text-foreground">
                      {ACTION_COPY.placesGuideTitle}
                    </Text>
                    <Text class="text-sm text-muted-foreground">{ACTION_COPY.placesGuideBody}</Text>
                  </View>
                </If>
                <If when={selectedPlaceId() !== null}>
                  <View class="gap-4">{placeDetailView}</View>
                </If>
              </View>
            </Scroll>
          </View>
        </View>
      );
    }
    return (
      <Scroll testID="places-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[640px] self-center gap-4">{placesListView}</View>
      </Scroll>
    );
  }
  if (cur.name === "place") {
    return (
      <Scroll testID="place-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">{placeDetailView}</View>
      </Scroll>
    );
  }
  if (cur.name === "activity") {
    return (
      <Scroll testID="activity-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">{activityDetailView}</View>
      </Scroll>
    );
  }
  if (cur.name === "publish") {
    return (
      <PublishScreen
        draft={draftAccessors}
        signedIn={() => session() !== null}
        navigate={navigate}
        now={now}
        narrow={narrow}
        currentDraft={currentDraft}
        step={publishStep}
        busy={publishBusy}
        error={publishError}
        result={publishResult}
        onNextStep={nextPublishStep}
        onSubmit={() => {
          void submitPublish();
        }}
        onBackToForm={() => {
          publishError.set(null);
          publishStep.set("form");
        }}
      />
    );
  }
  if (cur.name === "activity_edit") {
    return (
      <EditScreen
        draft={draftAccessors}
        signedIn={() => session() !== null}
        navigate={navigate}
        route={route}
        now={now}
        narrow={narrow}
        editId={editId}
        original={editOriginal}
        loading={editLoading}
        loadError={editLoadError}
        step={editStep}
        busy={editBusy}
        error={editError}
        errorReload={editErrorReload}
        keyLocked={editKeyLocked}
        currentDraft={currentDraft}
        onNextStep={nextEditStep}
        onSubmit={() => {
          void submitEdit();
        }}
        onReload={() => {
          void reloadEdit();
        }}
        onStepForm={() => editStep.set("form")}
        onBackToForm={() => {
          editError.set(null);
          editErrorReload.set(false);
          editStep.set("form");
        }}
      />
    );
  }
  if (cur.name === "messages" || cur.name === "conversation") {
    if (session() === null) {
      return (
        <Scroll testID="messages-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">{protectedContent("messages")}</View>
        </Scroll>
      );
    }
    if (!narrow()) {
      return (
        <View testID="messages-split" class="flex-1 flex-row">
          <View
            testID="messages-list-pane"
            class="w-[380px] border-r border-border"
            style={{ position: "relative" }}
          >
            {snowCap("festive-snow-cap-messages-list", 8, 2)}
            <Scroll testID="messages-list-scroll" class="flex-1" contentClass="p-5">
              <View class="w-full gap-4">{messagesListContent(messagesScreenProps)}</View>
            </Scroll>
          </View>
          <View testID="messages-detail-pane" class="flex-1" style={{ position: "relative" }}>
            {snowCap("festive-snow-cap-messages-detail", 8, 2)}
            <Scroll testID="conversation-wide-scroll" class="flex-1" contentClass="p-5">
              <View class="w-full max-w-[560px] self-center gap-4">
                <If when={cur.name !== "conversation"}>
                  {messagesGuideContent(messagesScreenProps)}
                </If>
                <If when={cur.name === "conversation"}>
                  {conversationContent(messagesScreenProps)}
                </If>
              </View>
            </Scroll>
          </View>
        </View>
      );
    }
    if (cur.name === "conversation") {
      return (
        <Scroll testID="conversation-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">
            {conversationContent(messagesScreenProps)}
          </View>
        </Scroll>
      );
    }
    return (
      <Scroll testID="messages-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">
          {messagesListContent(messagesScreenProps)}
        </View>
      </Scroll>
    );
  }
  if (cur.name === "notices" || cur.name === "notice") {
    if (session() === null) {
      return (
        <Scroll testID="notices-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">
            {protectedContent("messages", "正式通知")}
          </View>
        </Scroll>
      );
    }
    if (!narrow()) {
      return (
        <View testID="notices-split" class="flex-1 flex-row">
          <View
            testID="messages-list-pane"
            class="w-[380px] border-r border-border"
            style={{ position: "relative" }}
          >
            {snowCap("festive-snow-cap-messages-list", 8, 2)}
            <Scroll testID="messages-list-scroll" class="flex-1" contentClass="p-5">
              <View class="w-full gap-4">{messagesListContent(messagesScreenProps)}</View>
            </Scroll>
          </View>
          <View testID="notices-detail-pane" class="flex-1" style={{ position: "relative" }}>
            {snowCap("festive-snow-cap-notices-detail", 8, 2)}
            <Scroll
              testID={cur.name === "notice" ? "notice-wide-scroll" : "notices-wide-scroll"}
              class="flex-1"
              contentClass="p-5"
            >
              <View class="w-full max-w-[560px] self-center gap-4">
                <If when={cur.name === "notices"}>{noticesListView}</If>
                <If when={cur.name === "notice"}>{noticeDetailView}</If>
              </View>
            </Scroll>
          </View>
        </View>
      );
    }
    if (cur.name === "notice") {
      return (
        <Scroll testID="notice-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">{noticeDetailView}</View>
        </Scroll>
      );
    }
    return (
      <Scroll testID="notices-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">{noticesListView}</View>
      </Scroll>
    );
  }
  if (cur.name === "ask_host") {
    if (session() === null) {
      return (
        <Scroll testID="ask-host-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">
            {protectedContent("messages", "问发起人")}
          </View>
        </Scroll>
      );
    }
    return (
      <Scroll testID="ask-host-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">
          {askHostContent(messagesScreenProps)}
        </View>
      </Scroll>
    );
  }
  if (cur.name === "trips") {
    return (
      <Scroll testID="trips-scroll" class="flex-1" contentClass="p-5">
        <View class="w-full max-w-[560px] self-center gap-4">{protectedContent("trips")}</View>
      </Scroll>
    );
  }
  if (cur.name === "appearance") {
    return (
      <Scroll testID="appearance-scroll" class="flex-1" contentClass="p-5">
        <AppearancePage
          campaign={appearanceResolved().campaign}
          festiveOn={appearancePref().festive_decorations}
          theme={appearancePref().theme}
          mode={appearancePref().mode}
          syncError={appearanceSyncError()}
          onBack={() => goBack({ name: "me" })}
          onToggleFestive={setFestiveDecorations}
          onSelectTheme={setThemePreference}
          onSelectMode={setModePreference}
        />
      </Scroll>
    );
  }
  if (cur.name === "me") {
    if (session() === null) {
      return (
        <Scroll testID="me-scroll" class="flex-1" contentClass="p-5">
          <View class="w-full max-w-[560px] self-center gap-4">{protectedContent("me")}</View>
        </Scroll>
      );
    }
    return (
      <Scroll testID="me-scroll" class="flex-1" contentClass="px-5 pb-24 pt-5">
        {meContent(meScreenProps)}
      </Scroll>
    );
  }
  return (
    <Scroll class="flex-1" contentClass="p-5">
      <View class="w-full max-w-[560px] self-center gap-4">
        <Text class="text-base text-muted-foreground">页面不可用</Text>
      </View>
    </Scroll>
  );
}
