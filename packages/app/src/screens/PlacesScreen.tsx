import {
  createAnimatedValue,
  Easing,
  openUrl,
  reduceMotion,
  Scroll,
  signal,
  Text,
  token,
  View,
  WebView,
  windowSize,
} from "nsh";
import { CardSkeletonList, DetailSkeleton, InlineLoader } from "../motion";
import { Dialog, Input } from "nsh/base";
import { discoverTypeEmoji } from "../places/discover-filters";
import { ACTION_COPY, ACTIVITY_TYPES, PLACE_COPY, POSTER_COPY } from "../core/messages";
import {
  commonDiscoverTags,
  discoverTagEmoji,
  groupDiscoverTags,
  hasPlaceFilters,
  isPlaceFilterType,
  placeCardTags,
  placeSuitableText,
  selectedDiscoverTags,
  type PlaceFilterState,
} from "../places/place-filters";
import type { ActivityPublic, LocationPublic, Tag } from "../core/types";
import { webOrigin } from "../app/api";
import { placeExternalMapUrl, placeMapUrl } from "../places/place-map";
import {
  mapProviderAccessibilityLabel,
  mapProviderLabel,
  nativeMapUrl,
  webMapFallbackUrl,
  type MapLauncherHost,
  type NativeMapProvider,
} from "../places/map-launcher";
import { PlaceCover } from "../appearance/warm-ui";
import { ActivityCard } from "./ActivityCard";
import { discoverTagGroupTone, pickRandomId } from "./DiscoverScreen";
import { CloseIcon, SearchIcon } from "./icons";

/** The place-applicable activity types, in the discover chip order. */
const PLACE_TYPE_OPTIONS = ACTIVITY_TYPES.filter((entry) => isPlaceFilterType(entry.value));

function LocationCard(props: {
  item: () => LocationPublic;
  selected: () => boolean;
  compact: () => boolean;
  onPress: (id: string) => void;
}) {
  const item = (): LocationPublic => props.item();
  const suitable = (): string | null => placeSuitableText(item().suitable_activity_types);
  const cardTags = () => placeCardTags(item().tags, props.compact() ? 2 : 3);
  const openCount = (): number => item().open_activity_count;
  return (
    <View
      testID={`location-card-${item().id}`}
      role="button"
      accessibilityState={{ selected: props.selected() }}
      onPress={() => props.onPress(item().id)}
      class={
        props.compact()
          ? props.selected()
            ? "flex-row items-center gap-3 rounded-(--radius-card) border border-(--amber-line) bg-(--amber-soft) px-3 py-1.5 shadow-card active:opacity-90"
            : "flex-row items-center gap-3 rounded-(--radius-card) border border-border bg-card px-3 py-1.5 shadow-card hover:border-(--amber-line) active:opacity-90"
          : props.selected()
            ? "gap-2 rounded-(--radius-card) border border-(--amber-line) bg-(--amber-soft) p-3 shadow-card active:opacity-90"
            : "gap-2 rounded-(--radius-card) border border-border bg-card p-3 shadow-card hover:border-(--amber-line) active:opacity-90"
      }
    >
      <If when={props.compact()}>
        <PlaceCover
          place={item()}
          style={{ width: 56, height: 56 }}
          monogramSize={26}
          decorSize={44}
          radius={10}
          compact={true}
        />
        <View class="min-w-0 flex-1 gap-0.5">
          <View class="flex-row items-center gap-2">
            <Text
              style={{ flex: 1, minWidth: 0, numberOfLines: 1, textOverflow: "ellipsis" }}
              class="text-[15px] font-bold text-foreground"
            >
              {item().name}
            </Text>
            <If when={openCount() > 0}>
              <View
                class={
                  props.selected()
                    ? "shrink-0 rounded-(--radius-chip) border border-(--amber-line) bg-card px-2 py-0.5"
                    : "shrink-0 rounded-(--radius-chip) bg-(--amber-soft) px-2 py-0.5"
                }
              >
                <Text
                  testID={`location-count-${item().id}`}
                  class="text-xs font-semibold text-(--amber-ink)"
                >
                  {`${openCount()} 个活动可加入`}
                </Text>
              </View>
            </If>
          </View>
          <If when={suitable() !== null}>
            <Text
              testID={`location-suitable-${item().id}`}
              class="text-xs font-semibold text-(--amber-ink)"
            >
              {suitable() ?? ""}
            </Text>
          </If>
          <If when={cardTags().visible.length > 0}>
            <View
              testID={`location-tags-${item().id}`}
              class="flex-row flex-wrap items-center gap-1.5"
            >
              <Each of={cardTags().visible} key={(tagEntry) => tagEntry.id}>
                {(tagEntry) => {
                  const tag = tagEntry();
                  return (
                    <View class="rounded-(--radius-chip) border border-border bg-card px-2 py-0.5">
                      <Text class="text-xs text-(--ink-2)">
                        {`${discoverTagEmoji(tag)} ${tag.name}`}
                      </Text>
                    </View>
                  );
                }}
              </Each>
              <If when={cardTags().extra > 0}>
                <Text
                  testID={`location-tags-extra-${item().id}`}
                  class="text-xs font-semibold text-muted-foreground"
                >
                  {`+${cardTags().extra}`}
                </Text>
              </If>
            </View>
          </If>
        </View>
      </If>
      <If when={!props.compact()}>
        <View style={{ position: "relative", width: "100%" }}>
          <PlaceCover
            place={item()}
            style={{ width: "100%", height: 120, borderWidth: 1, borderColor: token("border") }}
            monogramSize={56}
            decorSize={92}
            radius={14}
          />
          <If when={openCount() > 0}>
            <View
              style={{ position: "absolute", top: 8, right: 8 }}
              class="rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-2.5 py-1 shadow-card"
            >
              <Text
                testID={`location-count-${item().id}`}
                class="text-xs font-semibold text-(--amber-ink)"
              >
                {`${openCount()} 个活动可加入`}
              </Text>
            </View>
          </If>
        </View>
        <View class="gap-1 px-0.5">
          <Text class="text-base font-bold leading-snug text-foreground">{item().name}</Text>
          <If when={suitable() !== null}>
            <Text
              testID={`location-suitable-${item().id}`}
              class="text-xs font-semibold text-(--amber-ink)"
            >
              {suitable() ?? ""}
            </Text>
          </If>
          <Text
            style={{ numberOfLines: 2, textOverflow: "ellipsis" }}
            class="text-sm text-muted-foreground"
          >
            {item().description}
          </Text>
          <If when={cardTags().visible.length > 0}>
            <View
              testID={`location-tags-${item().id}`}
              class="flex-row flex-wrap items-center gap-1.5 pt-0.5"
            >
              <Each of={cardTags().visible} key={(tagEntry) => tagEntry.id}>
                {(tagEntry) => {
                  const tag = tagEntry();
                  return (
                    <View class="rounded-(--radius-chip) border border-border bg-muted px-2 py-0.5">
                      <Text class="text-xs text-(--ink-2)">
                        {`${discoverTagEmoji(tag)} ${tag.name}`}
                      </Text>
                    </View>
                  );
                }}
              </Each>
              <If when={cardTags().extra > 0}>
                <Text
                  testID={`location-tags-extra-${item().id}`}
                  class="text-xs font-semibold text-muted-foreground"
                >
                  {`+${cardTags().extra}`}
                </Text>
              </If>
            </View>
          </If>
          <If when={openCount() === 0}>
            <Text testID={`location-count-${item().id}`} class="text-xs text-muted-foreground">
              暂无活动
            </Text>
          </If>
        </View>
      </If>
    </View>
  );
}

interface PlacesListProps {
  cityName: () => string;
  items: () => LocationPublic[];
  loading: () => boolean;
  error: () => string | null;
  cursor: () => string | null;
  loadingMore: () => boolean;
  filterState: () => PlaceFilterState;
  selectedId: () => string | null;
  tags: () => Tag[];
  /** Desktop split view: compact rows and wrapping filters instead of cards. */
  compact: () => boolean;
  searchFocused: () => boolean;
  searchInput: () => string;
  typePulse: ReturnType<typeof import("nsh").createAnimatedValue>;
  onSearchFocus: () => void;
  onSearchBlur: () => void;
  onChangeSearch: (value: string) => void;
  onSubmitSearch: () => void;
  onClearSearch: () => void;
  onPressType: (value: string | null) => void;
  onToggleOpenOnly: () => void;
  onClearFilters: () => void;
  onAddTag: (id: string) => void;
  onRemoveTag: (id: string) => void;
  onOpenTagSheet: () => void;
  onRetry: () => void;
  onLoadMore: () => void;
  onPressPlace: (id: string) => void;
}

export function PlacesList(props: PlacesListProps) {
  const diceScale = createAnimatedValue(1);

  function pulseAndPickRandomPlace(): void {
    const targetId = pickRandomId(props.items(), props.selectedId());
    if (targetId === null) return;
    if (!reduceMotion()) {
      void diceScale.stop();
      diceScale.set(1.08);
      void diceScale.timing(1, { duration: 180, easing: Easing.out(Easing.cubic) });
    }
    props.onPressPlace(targetId);
  }

  function placesSearchRow() {
    return (
      <View
        testID="places-search-row"
        class={
          props.searchFocused()
            ? "min-h-11 flex-row items-center gap-2 rounded-full border border-(--amber-line) bg-card px-3.5 shadow-card"
            : "min-h-11 flex-row items-center gap-2 rounded-full border border-(--input) bg-card px-3.5"
        }
        onFocusIn={props.onSearchFocus}
        onFocusOut={props.onSearchBlur}
      >
        <SearchIcon />
        <Input
          testID="places-search"
          value={props.searchInput()}
          onChange={(event) => props.onChangeSearch(event.value)}
          onSubmit={props.onSubmitSearch}
          placeholder={PLACE_COPY.searchPlaceholder}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          class="h-10 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground"
        />
        <If when={props.searchInput().length > 0}>
          <View
            testID="places-search-clear"
            role="button"
            accessibilityLabel={PLACE_COPY.clearSearch}
            onPress={props.onClearSearch}
            class="h-9 w-8 shrink-0 items-center justify-center rounded-full active:bg-(--amber-soft)"
          >
            <CloseIcon />
          </View>
        </If>
      </View>
    );
  }

  const chipStyle = () => (props.compact() ? { paddingHorizontal: 8 } : undefined);

  function typeChipList() {
    const state = () => props.filterState();
    const renderTypeTab = (value: string | null, label: string, emoji?: string) => {
      const selected = () => state().type === value;
      return (
        <View
          testID={value === null ? "places-type-all" : `places-type-${value}`}
          role="button"
          accessibilityLabel={`玩法：${label}`}
          accessibilityState={{ selected: selected() }}
          onPress={() => props.onPressType(value)}
          style={
            selected()
              ? { ...chipStyle(), position: "relative", transform: [{ scale: props.typePulse }] }
              : { ...chipStyle(), position: "relative" }
          }
          class="min-h-10 shrink-0 items-center justify-center px-1.5"
        >
          <View class="flex-row items-center gap-1">
            <If when={emoji !== undefined}>
              <Text class="text-xs">{emoji ?? ""}</Text>
            </If>
            <Text
              class={
                selected()
                  ? "text-[13px] font-bold text-foreground"
                  : "text-[13px] font-medium text-muted-foreground"
              }
            >
              {label}
            </Text>
          </View>
          <If when={selected()}>
            <View
              style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2.5 }}
              class="rounded-full bg-primary"
            />
          </If>
        </View>
      );
    };

    return (
      <>
        {renderTypeTab(null, "全部")}
        <Each of={PLACE_TYPE_OPTIONS} key={(entry) => entry.value}>
          {(entry) => {
            const option = () => entry();
            return renderTypeTab(option().value, option().label, discoverTypeEmoji(option().value));
          }}
        </Each>
      </>
    );
  }

  function openOnlyFilter() {
    const state = () => props.filterState();
    return (
      <View
        testID="places-open-only"
        style={chipStyle()}
        role="button"
        accessibilityLabel={PLACE_COPY.openOnly}
        accessibilityState={{ selected: state().hasOpen }}
        onPress={props.onToggleOpenOnly}
        class={
          state().hasOpen
            ? "min-h-8 shrink-0 flex-row items-center gap-1 rounded-lg border border-(--green) bg-(--green-soft) px-2.5 py-1"
            : "min-h-8 shrink-0 flex-row items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1"
        }
      >
        <Text
          class={
            state().hasOpen ? "text-xs font-semibold text-(--green)" : "text-xs text-(--ink-2)"
          }
        >
          {state().hasOpen ? `✓ ${PLACE_COPY.openOnly}` : `○ ${PLACE_COPY.openOnly}`}
        </Text>
      </View>
    );
  }

  function clearFilterButton() {
    return (
      <If when={hasPlaceFilters(props.filterState())}>
        <View
          testID="places-clear"
          style={chipStyle()}
          role="button"
          accessibilityLabel={PLACE_COPY.clearFilters}
          onPress={props.onClearFilters}
          class="min-h-10 shrink-0 items-center justify-center rounded-lg px-2 active:bg-(--amber-soft)"
        >
          <Text class="text-xs font-semibold text-(--amber-ink)">{PLACE_COPY.clearFilters}</Text>
        </View>
      </If>
    );
  }

  function placesTypeRow() {
    return (
      <View class="flex-row items-center border-b border-border">
        <Scroll
          testID="places-type-scroll"
          horizontal={true}
          scrollbar={false}
          class="flex-1"
          contentClass="flex-row items-center gap-2"
        >
          {typeChipList()}
        </Scroll>
        {clearFilterButton()}
      </View>
    );
  }

  // Desktop: tabs wrap onto as many lines as they need so none is cut in half.
  function placesTypeWrap() {
    return (
      <View
        testID="places-type-wrap"
        class="flex-row flex-wrap items-center gap-x-2 border-b border-border"
      >
        {typeChipList()}
        {clearFilterButton()}
      </View>
    );
  }

  function selectedTagChipList() {
    const state = () => props.filterState();
    return (
      <Each
        of={selectedDiscoverTags(props.tags(), state().tagIds)}
        key={(entry) => `selected-${entry.id}`}
      >
        {(entry) => {
          const tag = () => entry();
          return (
            <View
              testID={`places-tag-${tag().id}`}
              style={chipStyle()}
              role="button"
              accessibilityLabel={`已选标签：${tag().name}，点按取消`}
              accessibilityState={{ selected: true }}
              onPress={() => props.onRemoveTag(tag().id)}
              class="min-h-8 shrink-0 flex-row items-center gap-1 rounded-lg border border-(--amber-line) bg-(--amber-soft) px-2.5 py-1"
            >
              <Text class="text-xs font-semibold text-(--amber-ink)">{`# ${tag().name}`}</Text>
              <Text class="text-sm font-bold text-(--amber-ink)">×</Text>
            </View>
          );
        }}
      </Each>
    );
  }

  function commonTagChipList() {
    const state = () => props.filterState();
    return (
      <Each
        of={commonDiscoverTags(props.tags(), state().tagIds)}
        key={(entry) => `common-${entry.id}`}
      >
        {(entry) => {
          const tag = () => entry();
          return (
            <View
              testID={`places-tag-common-${tag().id}`}
              style={chipStyle()}
              role="button"
              accessibilityLabel={`标签：${tag().name}`}
              accessibilityState={{ selected: false }}
              onPress={() => props.onAddTag(tag().id)}
              class="min-h-8 shrink-0 flex-row items-center gap-1 rounded-lg border border-transparent bg-muted px-2.5 py-1 active:bg-(--amber-soft)"
            >
              <Text class="text-xs text-(--ink-2)">{`# ${tag().name}`}</Text>
            </View>
          );
        }}
      </Each>
    );
  }

  function tagsOpenFilter() {
    const state = () => props.filterState();
    return (
      <View
        testID="places-tags-open"
        style={chipStyle()}
        role="button"
        accessibilityLabel={
          state().tagIds.length > 0 ? `选择标签，已选 ${state().tagIds.length} 个` : "选择标签"
        }
        onPress={props.onOpenTagSheet}
        class={
          state().tagIds.length > 0
            ? "min-h-8 shrink-0 items-center justify-center rounded-lg border border-(--amber-line) bg-(--amber-soft) px-2.5 py-1 active:bg-(--amber-border)"
            : "min-h-8 shrink-0 items-center justify-center rounded-lg border border-transparent bg-muted px-2.5 py-1 active:bg-(--amber-soft)"
        }
      >
        <Text
          class={
            state().tagIds.length > 0
              ? "text-xs font-semibold text-(--amber-ink)"
              : "text-xs font-semibold text-(--ink-2)"
          }
        >
          {state().tagIds.length > 0 ? `标签 · ${state().tagIds.length}` : PLACE_COPY.tagsOpen}
        </Text>
      </View>
    );
  }

  function placesTagRow() {
    return (
      <View class="flex-row items-center gap-2">
        {openOnlyFilter()}
        <If when={props.tags().length > 0}>
          <View class="h-4 w-px shrink-0 bg-border" />
          <Scroll
            testID="places-tag-scroll"
            horizontal={true}
            scrollbar={false}
            class="flex-1"
            contentClass="flex-row items-center gap-2"
          >
            {selectedTagChipList()}
            {commonTagChipList()}
          </Scroll>
          {tagsOpenFilter()}
        </If>
      </View>
    );
  }

  function placesTagWrap() {
    return (
      <View testID="places-tag-wrap" class="flex-row flex-wrap items-center gap-1">
        {openOnlyFilter()}
        <If when={props.tags().length > 0}>
          <View class="my-1 h-4 w-px shrink-0 bg-border" />
          {selectedTagChipList()}
          {commonTagChipList()}
          {tagsOpenFilter()}
        </If>
      </View>
    );
  }

  function placesFilters() {
    return (
      <View testID="places-filters" class="gap-2">
        {props.compact() ? placesTypeWrap() : placesTypeRow()}
        {props.compact() ? placesTagWrap() : placesTagRow()}
      </View>
    );
  }

  function resultCountText(): string {
    const total = props.items().length;
    if (props.cursor() !== null) return `${PLACE_COPY.resultCountMore} ${total} 个地点`;
    if (hasPlaceFilters(props.filterState()))
      return `${PLACE_COPY.resultCountFiltered} ${total} 个地点`;
    return `${PLACE_COPY.resultCountAll} ${total} 个地点`;
  }

  return (
    <View class={props.compact() ? "gap-2" : "gap-3"}>
      <If when={!props.compact()}>
        <View class="flex-row items-center justify-between gap-2">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            地点 · 城市好去处
          </Text>
          <If when={!props.loading() && props.error() === null && props.items().length >= 2}>
            <View
              testID="places-random-pick"
              role="button"
              accessibilityLabel="随便去哪，随机挑一个地点"
              onPress={pulseAndPickRandomPlace}
              style={{ transform: [{ scale: diceScale }] }}
              class="min-h-8 shrink-0 flex-row items-center gap-1 rounded-full border border-(--amber-line) bg-(--amber-soft) px-2.5 py-0.5 hover:border-primary active:opacity-80"
            >
              <Text class="text-xs">🎲</Text>
              <Text class="text-xs font-semibold text-(--amber-ink)">随便去哪</Text>
            </View>
          </If>
        </View>
      </If>
      <View class="flex-row items-center justify-between gap-2">
        <Text
          role="header"
          accessibilityLevel={1}
          class="flex-1 text-2xl font-extrabold tracking-tight text-foreground"
        >
          {`逛${props.cityName()}的地点`}
        </Text>
        <If when={props.compact() && !props.loading() && props.error() === null}>
          <View class="shrink-0 flex-row items-center gap-2">
            <If when={props.items().length >= 2}>
              <View
                testID="places-random-pick"
                role="button"
                accessibilityLabel="随便去哪，随机挑一个地点"
                onPress={pulseAndPickRandomPlace}
                style={{ transform: [{ scale: diceScale }] }}
                class="min-h-7 shrink-0 flex-row items-center gap-1 rounded-full border border-(--amber-line) bg-(--amber-soft) px-2.5 py-0.5 hover:border-primary active:opacity-80"
              >
                <Text class="text-xs">🎲</Text>
                <Text class="text-xs font-semibold text-(--amber-ink)">随便去哪</Text>
              </View>
            </If>
            <If when={props.items().length > 0}>
              <Text testID="places-result-count" class="shrink-0 text-xs text-muted-foreground">
                {resultCountText()}
              </Text>
            </If>
          </View>
        </If>
      </View>
      {placesSearchRow()}
      {placesFilters()}

      <If when={props.loading()}>
        <CardSkeletonList
          testID="places-loading"
          label="正在探索好去处…"
          count={3}
          variant="place"
        />
      </If>

      <If when={!props.loading() && props.error() !== null}>
        <Text testID="places-error" class="text-base text-destructive">
          {props.error() ?? ""}
        </Text>
        <View
          testID="places-retry"
          role="button"
          onPress={props.onRetry}
          class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-base font-semibold text-(--ink-2)">重试</Text>
        </View>
      </If>

      <If when={!props.loading() && props.error() === null && props.items().length === 0}>
        <If when={hasPlaceFilters(props.filterState())}>
          <View
            testID="places-empty-filtered"
            class="gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          >
            <View class="gap-2">
              <Text class="text-base font-bold text-foreground">
                {PLACE_COPY.filteredEmptyTitle}
              </Text>
              <Text class="text-sm text-muted-foreground">{PLACE_COPY.filteredEmptyBody}</Text>
            </View>
            <View
              testID="places-empty-clear"
              role="button"
              onPress={props.onClearFilters}
              class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">{PLACE_COPY.clearConditions}</Text>
            </View>
          </View>
        </If>
        <If when={!hasPlaceFilters(props.filterState())}>
          <View
            testID="places-empty"
            class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          >
            <Text class="text-base font-bold text-foreground">这座城还在探路中</Text>
            <Text class="text-sm text-muted-foreground">等我们踩好点，新地点就会亮出来。</Text>
          </View>
        </If>
      </If>

      <If when={!props.loading() && props.error() === null && props.items().length > 0}>
        <View role="list" class={props.compact() ? "gap-1" : "gap-3"}>
          <Each of={props.items()} key={(entry) => entry.id}>
            {(entry) => {
              return (
                <LocationCard
                  item={entry}
                  selected={() => props.selectedId() === entry().id}
                  compact={props.compact}
                  onPress={props.onPressPlace}
                />
              );
            }}
          </Each>
        </View>
        <If when={props.cursor() !== null}>
          <View
            testID="places-load-more"
            role="button"
            accessibilityState={{ disabled: props.loadingMore() }}
            onPress={() => {
              if (!props.loadingMore()) props.onLoadMore();
            }}
            class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            {props.loadingMore() ? (
              <InlineLoader label="正在加载更多地点…" />
            ) : (
              <Text class="text-sm font-semibold text-(--ink-2)">加载更多地点</Text>
            )}
          </View>
        </If>
      </If>
    </View>
  );
}

interface PlacesTagSheetProps {
  narrow: () => boolean;
  tags: () => Tag[];
  draft: () => string[];
  onClose: () => void;
  onToggleDraft: (id: string) => void;
  onResetDraft: () => void;
  onConfirm: () => void;
}

export function PlacesTagSheet(props: PlacesTagSheetProps) {
  return (
    <Dialog
      testID="places-tag-sheet"
      open={true}
      role="dialog"
      accessibilityLabel={PLACE_COPY.tagSheetTitle}
      onOpenChange={(event) => {
        if (!event.open) props.onClose();
      }}
      class={
        props.narrow()
          ? "mt-auto w-full flex-col gap-0 overflow-hidden rounded-t-(--radius-panel) bg-card shadow-panel"
          : "mx-auto my-auto w-full max-w-[480px] flex-col gap-0 overflow-hidden rounded-(--radius-panel) bg-card shadow-panel"
      }
      style={{ maxHeight: Math.round(windowSize().height * (props.narrow() ? 0.78 : 0.85)) }}
      backdropTestID="places-tag-sheet-backdrop"
      backdropClass="bg-(--overlay)"
    >
      <View class="flex-row items-start justify-between gap-3 px-5 pb-3 pt-4">
        <View class="flex-1 gap-1">
          <Text
            testID="places-tag-sheet-title"
            role="header"
            accessibilityLevel={1}
            class="text-xl font-extrabold tracking-tight text-foreground"
          >
            {PLACE_COPY.tagSheetTitle}
          </Text>
          <Text class="text-sm text-muted-foreground">{PLACE_COPY.tagSheetSubtitle}</Text>
        </View>
        <View
          testID="places-tag-sheet-close"
          role="button"
          accessibilityLabel={PLACE_COPY.tagSheetCancel}
          onPress={props.onClose}
          class="h-10 w-10 shrink-0 items-center justify-center rounded-full active:bg-(--amber-soft)"
        >
          <CloseIcon />
        </View>
      </View>
      <Scroll
        testID="places-tag-sheet-scroll"
        style={{
          maxHeight: Math.max(
            200,
            Math.round(windowSize().height * (props.narrow() ? 0.78 : 0.85)) - 200,
          ),
        }}
        contentClass="gap-4 px-5 pb-4"
      >
        <If when={props.tags().length === 0}>
          <Text class="text-sm text-muted-foreground">暂无标签</Text>
        </If>
        <Each of={groupDiscoverTags(props.tags())} key={(entry) => entry.id}>
          {(entry) => {
            const group = entry();
            const tone = discoverTagGroupTone(group.id);
            return (
              <View class="gap-2">
                <Text class={`text-sm font-bold ${tone.text}`}>
                  {`${group.emoji} ${group.title}`}
                </Text>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={group.tags} key={(tagEntry) => tagEntry.id}>
                    {(tagEntry) => {
                      const tag = () => tagEntry();
                      const selected = () => props.draft().includes(tag().id);
                      return (
                        <View
                          testID={`places-tag-option-${tag().id}`}
                          role="button"
                          accessibilityLabel={`# ${tag().name}`}
                          accessibilityState={{ selected: selected() }}
                          onPress={() => props.onToggleDraft(tag().id)}
                          class={
                            selected()
                              ? "min-h-10 flex-row items-center gap-1 rounded-(--radius-chip) bg-primary px-3 py-1.5"
                              : `min-h-10 flex-row items-center gap-1 rounded-(--radius-chip) border px-3 py-1.5 ${tone.chip}`
                          }
                        >
                          <Text
                            class={
                              selected()
                                ? "text-xs font-semibold text-primary-foreground"
                                : `text-xs ${tone.text}`
                            }
                          >
                            {`# ${tag().name}`}
                          </Text>
                          <If when={selected()}>
                            <Text class="text-xs font-bold text-primary-foreground">✓</Text>
                          </If>
                        </View>
                      );
                    }}
                  </Each>
                </View>
              </View>
            );
          }}
        </Each>
      </Scroll>
      <View class="flex-row gap-2 border-t border-border bg-card px-5 pb-5 pt-3">
        <View
          testID="places-tag-reset"
          role="button"
          accessibilityState={{ disabled: props.draft().length === 0 }}
          onPress={props.onResetDraft}
          class="min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">{PLACE_COPY.tagSheetReset}</Text>
        </View>
        <View
          testID="places-tag-cancel"
          role="button"
          onPress={props.onClose}
          class="min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">{PLACE_COPY.tagSheetCancel}</Text>
        </View>
        <View
          testID="places-tag-apply"
          role="button"
          onPress={props.onConfirm}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-4 shadow-amber active:bg-(--amber-deep)"
        >
          <Text class="text-sm font-bold text-primary-foreground">{PLACE_COPY.tagSheetApply}</Text>
        </View>
      </View>
    </Dialog>
  );
}

interface PlaceDetailProps {
  split: () => boolean;
  showBack: () => boolean;
  notice: () => string | null;
  loading: () => boolean;
  error: () => string | null;
  place: () => LocationPublic | null;
  activities: () => ActivityPublic[];
  activitiesCursor: () => string | null;
  activitiesLoading: () => boolean;
  activitiesError: () => string | null;
  narrow: () => boolean;
  onBack: () => void;
  narrowGuest: () => boolean;
  onShare: () => void;
  onRetryPlace: () => void;
  onRetryActivities: () => void;
  onSeePlaces: () => void;
  onSeeAll: () => void;
  onLoadMoreActivities: () => void;
  onPressActivity: (id: string) => void;
  effectiveScheme: () => "light" | "dark";
  mapLauncher?: MapLauncherHost | null;
}

export function PlaceDetail(props: PlaceDetailProps) {
  const place = () => props.place();
  const activities = () => props.activities();
  const suitable = () => placeSuitableText(place()?.suitable_activity_types);
  const placeTags = () => place()?.tags ?? [];
  const description = (): string => {
    const current = place();
    return current && current.description.length > 0 ? current.description : "暂无介绍";
  };
  const hasAddress = (): boolean => {
    const current = place();
    return current !== null && current.address !== null && current.address.length > 0;
  };
  const hasNativeMapLauncher = (): boolean =>
    props.mapLauncher !== undefined && props.mapLauncher !== null;
  const mapErrorUrl = signal<string | null>(null);
  const mapChooserOpen = signal(false);
  const mapProviders = signal<readonly NativeMapProvider[]>([]);
  const mapActionError = signal<string | null>(null);
  const mapUrl = (): string | null => {
    const current = place();
    return current === null ? null : placeMapUrl(current, undefined, props.effectiveScheme());
  };
  const mapFailed = (): boolean => {
    const url = mapUrl();
    return url !== null && mapErrorUrl() === url;
  };
  const externalMapUrl = (): string | null => {
    const current = place();
    return current === null ? null : placeExternalMapUrl(current);
  };
  function openWebFallback(current: LocationPublic): void {
    const url = webMapFallbackUrl(current, webOrigin(), props.effectiveScheme());
    void openUrl(url)
      .then((result) => {
        if (!result.opened) mapActionError.set("无法打开地图，请复制地点地址后重试");
      })
      .catch(() => mapActionError.set("无法打开地图，请复制地点地址后重试"));
  }
  function openNativeMap(current: LocationPublic, provider: NativeMapProvider): void {
    const launcher = props.mapLauncher;
    if (launcher === undefined || launcher === null) {
      openWebFallback(current);
      return;
    }
    const url = nativeMapUrl(provider, current);
    void launcher
      .open(provider, url)
      .then((opened) => {
        if (!opened) {
          mapActionError.set("系统地图不可用，已打开网页地图");
          openWebFallback(current);
        }
      })
      .catch(() => {
        mapActionError.set("系统地图不可用，已打开网页地图");
        openWebFallback(current);
      });
  }
  function openExternalMap(): void {
    const current = place();
    if (current === null) return;
    mapActionError.set(null);
    const launcher = props.mapLauncher;
    if (launcher === undefined || launcher === null) {
      const url = externalMapUrl();
      if (url === null) {
        openWebFallback(current);
        return;
      }
      void openUrl(url)
        .then((result) => {
          if (!result.opened) openWebFallback(current);
        })
        .catch(() => openWebFallback(current));
      return;
    }
    if (launcher.os === "android") {
      openNativeMap(current, "android");
      return;
    }
    void launcher
      .availableProviders()
      .then((providers) => {
        if (providers.length === 0) {
          mapActionError.set("没有可用的系统地图，已打开网页地图");
          openWebFallback(current);
          return;
        }
        if (providers.length === 1) {
          openNativeMap(current, providers[0]);
          return;
        }
        mapProviders.set(providers);
        mapChooserOpen.set(true);
      })
      .catch(() => {
        mapActionError.set("没有可用的系统地图，已打开网页地图");
        openWebFallback(current);
      });
  }
  function shareButton() {
    return (
      <View
        testID="place-share"
        role="button"
        onPress={props.onShare}
        class="ml-auto min-h-11 shrink-0 flex-row items-center rounded-(--radius-chip) px-2 py-1"
      >
        <Text class="text-sm font-semibold text-(--amber-ink) underline underline-offset-2">
          {POSTER_COPY.placeShare}
        </Text>
      </View>
    );
  }
  return (
    <View class="gap-4">
      <If when={!props.split()}>
        <View class="flex-row items-center justify-between gap-2">
          <If when={props.showBack()}>
            <View
              testID="place-back"
              role="button"
              onPress={props.onBack}
              class="min-h-11 justify-center px-1"
            >
              <Text class="text-sm text-muted-foreground">{ACTION_COPY.back}</Text>
            </View>
          </If>
          <If
            when={
              !props.narrowGuest() && !props.loading() && props.error() === null && place() !== null
            }
          >
            {shareButton()}
          </If>
        </View>
      </If>
      <If when={props.notice() !== null}>
        <Text testID="notice" class="text-base text-foreground">
          {props.notice() ?? ""}
        </Text>
      </If>
      <If when={props.loading()}>
        <DetailSkeleton testID="place-loading" label="正在打开地点详情…" variant="activity" />
      </If>

      <If when={!props.loading() && props.error() !== null}>
        <Text testID="place-error" class="text-base text-destructive">
          {props.error() ?? ""}
        </Text>
        <View
          testID="place-retry"
          role="button"
          onPress={props.onRetryPlace}
          class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-base font-semibold text-(--ink-2)">重试</Text>
        </View>
      </If>

      <If when={!props.loading() && props.error() === null && place() !== null}>
        <PlaceCover
          testID="place-detail-cover"
          place={place() ?? { id: "", name: "" }}
          style={{
            width: "100%",
            height: props.split() ? 180 : 136,
            borderWidth: 1,
            borderColor: token("border"),
          }}
          monogramSize={props.split() ? 96 : 72}
          decorSize={props.split() ? 148 : 116}
          radius={12}
        />
        <If when={!props.split()}>
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            地点 · 详细介绍
          </Text>
        </If>
        <View class="flex-row items-start justify-between gap-3">
          <Text
            testID="place-name"
            role="header"
            accessibilityLevel={1}
            class="flex-1 text-2xl font-extrabold tracking-tight text-foreground"
          >
            {place()?.name ?? ""}
          </Text>
          <If when={props.split()}>{shareButton()}</If>
        </View>
        <Text testID="place-description" class="text-base text-foreground">
          {description()}
        </Text>
        <If when={hasAddress()}>
          <Text testID="place-address" class="text-sm text-muted-foreground">
            {place()?.address ?? ""}
          </Text>
        </If>
        <If when={mapUrl() !== null || hasNativeMapLauncher()}>
          <View
            testID="place-map-card"
            class="overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card"
          >
            <If when={mapUrl() !== null && !mapFailed()}>
              <WebView
                testID="place-map"
                src={mapUrl() ?? ""}
                scrollable={false}
                style={{ width: "100%", height: 240 }}
                onLoadStart={() => mapErrorUrl.set(null)}
                onError={() => mapErrorUrl.set(mapUrl())}
              />
            </If>
            <If when={mapUrl() === null || mapFailed()}>
              <View
                testID="place-map-fallback"
                class="h-[240px] items-center justify-center gap-2 bg-(--amber-soft) px-5"
              >
                <Text class="text-base font-bold text-foreground">地图暂时无法加载</Text>
                <Text class="text-sm text-muted-foreground">
                  {place()?.address ?? place()?.name ?? "该地点"}
                </Text>
              </View>
            </If>
            <View class="flex-row items-center justify-between gap-3 border-t border-border px-4 py-3">
              <Text class="flex-1 text-sm text-muted-foreground">查看地点位置</Text>
              <View
                testID="place-open-map"
                role="button"
                accessibilityLabel={hasNativeMapLauncher() ? "打开系统地图" : "在网页地图中打开"}
                onPress={openExternalMap}
                class="min-h-10 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-sm font-bold text-primary-foreground">
                  {hasNativeMapLauncher() ? "打开系统地图" : "在地图中打开"}
                </Text>
              </View>
            </View>
            <If when={mapActionError() !== null}>
              <Text testID="place-map-error" class="px-4 pb-3 text-sm text-(--amber-ink)">
                {mapActionError() ?? ""}
              </Text>
            </If>
          </View>
        </If>
        <Dialog
          testID="place-map-chooser"
          open={mapChooserOpen()}
          role="dialog"
          accessibilityLabel="选择地图应用"
          onOpenChange={(event) => {
            if (!event.open) mapChooserOpen.set(false);
          }}
          class="mx-auto my-auto w-full max-w-[420px] gap-4 rounded-(--radius-panel) bg-card p-5 shadow-panel"
          backdropClass="bg-(--overlay)"
        >
          <View class="gap-1">
            <Text
              role="header"
              accessibilityLevel={1}
              class="text-lg font-extrabold text-foreground"
            >
              选择地图应用
            </Text>
            <Text class="text-sm text-muted-foreground">选择已安装的地图打开地点</Text>
          </View>
          <View class="gap-2">
            <Each of={mapProviders()} key={(provider) => provider}>
              {(entry) => {
                const provider = entry();
                return (
                  <View
                    testID={`place-map-provider-${provider}`}
                    role="button"
                    accessibilityLabel={mapProviderAccessibilityLabel(provider)}
                    onPress={() => {
                      mapChooserOpen.set(false);
                      const current = place();
                      if (current !== null) openNativeMap(current, provider);
                    }}
                    class="min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
                  >
                    <Text class="text-base font-semibold text-foreground">
                      {mapProviderLabel(provider)}
                    </Text>
                  </View>
                );
              }}
            </Each>
          </View>
          <View
            testID="place-map-chooser-cancel"
            role="button"
            accessibilityLabel="取消选择地图"
            onPress={() => mapChooserOpen.set(false)}
            class="min-h-11 items-center justify-center rounded-(--radius-chip) px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">取消</Text>
          </View>
        </Dialog>
        <If when={suitable() !== null}>
          <Text testID="place-suitable" class="text-sm font-semibold text-(--amber-ink)">
            {suitable() ?? ""}
          </Text>
        </If>
        <If when={placeTags().length > 0}>
          <View testID="place-tags" class="flex-row flex-wrap items-center gap-1.5">
            <Each of={placeTags()} key={(tagEntry) => tagEntry.id}>
              {(tagEntry) => {
                const tag = tagEntry();
                return (
                  <View class="rounded-(--radius-chip) border border-border bg-card px-3 py-1">
                    <Text class="text-xs text-(--ink-2)">
                      {`${discoverTagEmoji(tag)} ${tag.name}`}
                    </Text>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>

        <View class="gap-1">
          <Text class="text-lg font-bold text-foreground">这里的活动</Text>
          <If when={!props.split() || !props.activitiesLoading() || activities().length > 0}>
            <Text testID="place-activity-count" class="text-sm text-muted-foreground">
              {`${place()?.open_activity_count ?? 0} 个活动`}
            </Text>
          </If>
        </View>

        <If when={props.activitiesLoading() && activities().length === 0}>
          <InlineLoader testID="place-activities-loading" label="正在加载这里的活动…" />
        </If>

        <If when={props.activitiesError() !== null}>
          <Text testID="place-activities-error" class="text-base text-destructive">
            {props.activitiesError() ?? ""}
          </Text>
          <View
            testID="place-activities-retry"
            role="button"
            onPress={props.onRetryActivities}
            class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">重试</Text>
          </View>
        </If>

        <If
          when={
            !props.activitiesLoading() &&
            props.activitiesError() === null &&
            activities().length === 0
          }
        >
          <View
            testID="place-empty"
            class="gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          >
            <Text class="text-base font-bold text-foreground">
              {ACTION_COPY.placeActivitiesEmptyTitle}
            </Text>
            <Text class="text-sm text-muted-foreground">
              {props.narrow()
                ? ACTION_COPY.placeActivitiesEmptyBody
                : ACTION_COPY.placeActivitiesEmptyBodyWide}
            </Text>
            <View class="flex-row flex-wrap gap-2">
              <If when={!props.split()}>
                <View
                  testID="place-see-places"
                  role="button"
                  onPress={props.onSeePlaces}
                  class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
                >
                  <Text class="text-sm font-semibold text-(--ink-2)">
                    {ACTION_COPY.placeSeeOtherPlaces}
                  </Text>
                </View>
              </If>
              <View
                testID="place-see-all"
                role="button"
                onPress={props.onSeeAll}
                class="min-h-11 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-sm font-bold text-primary-foreground">
                  {props.narrow() ? ACTION_COPY.placeSeeAll : ACTION_COPY.placeSeeAllWide}
                </Text>
              </View>
            </View>
          </View>
        </If>

        <If when={props.activitiesError() === null && activities().length > 0}>
          <View role="list" class="gap-3">
            <Each of={props.activities()} key={(entry) => entry.id}>
              {(entry) => <ActivityCard item={entry} onPress={props.onPressActivity} />}
            </Each>
          </View>
          <If when={props.activitiesCursor() !== null}>
            <View
              testID="place-load-more"
              role="button"
              accessibilityState={{ disabled: props.activitiesLoading() }}
              onPress={props.onLoadMoreActivities}
              class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
            >
              {props.activitiesLoading() ? (
                <InlineLoader label="正在加载更多活动…" />
              ) : (
                <Text class="text-sm font-semibold text-(--ink-2)">加载更多活动</Text>
              )}
            </View>
          </If>
        </If>
      </If>
    </View>
  );
}
