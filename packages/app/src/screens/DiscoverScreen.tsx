import { createAnimatedValue, Easing, reduceMotion, Scroll, Text, View, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import {
  discoverActiveFilterLabel,
  discoverTagSheetConfirmLabel,
  discoverTypeEmoji,
  type DiscoverTagGroupId,
} from "../places/discover-filters";
import { ACTION_COPY, ACTIVITY_TYPES } from "../core/messages";
import { groupDiscoverTags, selectedDiscoverTags } from "../places/place-filters";
import { CardSkeletonList, InlineLoader } from "../motion";
import type { ActivityPublic, Tag } from "../core/types";
import { ActivityCard } from "./ActivityCard";
import { CloseIcon } from "./icons";

export function discoverTagGroupTone(group: DiscoverTagGroupId): { chip: string; text: string } {
  switch (group) {
    case "outdoor":
      return { chip: "border-(--green-soft) bg-(--green-soft)", text: "text-(--green)" };
    case "city":
      return {
        chip: "border-(--amber-border) bg-(--amber-soft)",
        text: "text-(--amber-ink)",
      };
    case "social":
      return { chip: "border-(--pink) bg-(--pink)", text: "text-(--pink-ink)" };
    default:
      return { chip: "border-border bg-muted", text: "text-(--ink-2)" };
  }
}

export function pickRandomId<T extends { id: string }>(
  items: T[],
  currentId: string | null,
  randomFn: () => number = Math.random,
): string | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0]!.id;
  const pool = currentId === null ? items : items.filter((item) => item.id !== currentId);
  const candidates = pool.length > 0 ? pool : items;
  const index = Math.floor(randomFn() * candidates.length) % candidates.length;
  return candidates[Math.max(0, index)]!.id;
}

function chunkIntoPairs<T extends { id: string }>(
  items: T[],
): { key: string; left: T; right: T | null }[] {
  const rows: { key: string; left: T; right: T | null }[] = [];
  for (let i = 0; i < items.length; i += 2) {
    const left = items[i]!;
    const right = items[i + 1] ?? null;
    rows.push({ key: `${left.id}-${i}`, left, right });
  }
  return rows;
}

interface DiscoverListProps {
  cityName: () => string;
  items: () => ActivityPublic[];
  loading: () => boolean;
  error: () => string | null;
  cursor: () => string | null;
  loadingMore: () => boolean;
  selectedId: () => string | null;
  tags: () => Tag[];
  filterState: () => { type: string | null; tagIds: string[] };
  typePulse: ReturnType<typeof createAnimatedValue>;
  /** Desktop wide list pane: render cards in a clean two-column grid. */
  wideGrid?: () => boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  onPressActivity: (id: string) => void;
  onClearFilters: () => void;
  onPressType: (value: string | null) => void;
  onAddTag: (id: string) => void;
  onRemoveTag: (id: string) => void;
  onOpenTagSheet: () => void;
}

export function DiscoverList(props: DiscoverListProps) {
  const diceScale = createAnimatedValue(1);

  function hasDiscoverFilters(): boolean {
    const state = props.filterState();
    return state.type !== null || state.tagIds.length > 0;
  }

  function hasSelectedTags(): boolean {
    return props.filterState().tagIds.length > 0;
  }

  function pulseAndPickRandom(): void {
    const targetId = pickRandomId(props.items(), props.selectedId());
    if (targetId === null) return;
    if (!reduceMotion()) {
      void diceScale.stop();
      diceScale.set(1.08);
      void diceScale.timing(1, { duration: 180, easing: Easing.out(Easing.cubic) });
    }
    props.onPressActivity(targetId);
  }

  function filterSheetButton() {
    const count = () => props.filterState().tagIds.length;
    return (
      <View
        testID="filter-tags-open"
        role="button"
        accessibilityLabel={count() > 0 ? `筛选标签，已选 ${count()} 个` : "筛选标签"}
        onPress={props.onOpenTagSheet}
        class={
          count() > 0
            ? "min-h-9 shrink-0 flex-row items-center gap-1 rounded-full border border-(--amber-line) bg-(--amber-soft) px-3 py-1 active:opacity-80"
            : "min-h-9 shrink-0 flex-row items-center gap-1 rounded-full border border-border bg-card px-3 py-1 hover:border-(--amber-line) active:bg-(--amber-soft)"
        }
      >
        <Text
          class={
            count() > 0
              ? "text-xs font-semibold text-(--amber-ink)"
              : "text-xs font-semibold text-(--ink-2)"
          }
        >
          {count() > 0 ? `筛选 · ${count()}` : "筛选"}
        </Text>
      </View>
    );
  }

  function discoverTypeRow() {
    const renderTypeTab = (value: string | null, label: string, emoji?: string) => {
      const selected = () => props.filterState().type === value;
      return (
        <View
          testID={value === null ? "filter-type-all" : `filter-type-${value}`}
          role="button"
          accessibilityLabel={`玩法：${label}`}
          accessibilityState={{ selected: selected() }}
          onPress={() => props.onPressType(value)}
          style={
            selected()
              ? { position: "relative", transform: [{ scale: props.typePulse }] }
              : { position: "relative" }
          }
          class="min-h-10 shrink-0 items-center justify-center px-1.5 active:opacity-75"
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
      <View class="flex-row items-center gap-2 border-b border-border pb-0.5">
        <Scroll
          testID="discover-type-scroll"
          horizontal={true}
          scrollbar={false}
          class="flex-1"
          contentClass="flex-row items-center gap-1.5"
        >
          {renderTypeTab(null, "全部")}
          <Each of={ACTIVITY_TYPES} key={(entry) => entry.value}>
            {(entry) => {
              const option = entry();
              return renderTypeTab(option.value, option.label, discoverTypeEmoji(option.value));
            }}
          </Each>
        </Scroll>
        <If when={props.tags().length > 0}>{filterSheetButton()}</If>
      </View>
    );
  }

  function selectedTagsRow() {
    return (
      <If when={hasSelectedTags() || hasDiscoverFilters()}>
        <View class="flex-row items-center gap-2">
          <Scroll
            testID="discover-tag-scroll"
            horizontal={true}
            scrollbar={false}
            class="flex-1"
            contentClass="flex-row items-center gap-1.5"
          >
            <Each
              of={selectedDiscoverTags(props.tags(), props.filterState().tagIds)}
              key={(entry) => `selected-${entry.id}`}
            >
              {(entry) => {
                const tag = entry();
                return (
                  <View
                    testID={`filter-tag-${tag.id}`}
                    role="button"
                    accessibilityLabel={`已选标签：${tag.name}，点按取消`}
                    accessibilityState={{ selected: true }}
                    onPress={() => props.onRemoveTag(tag.id)}
                    class="min-h-8 shrink-0 flex-row items-center gap-1 rounded-full border border-(--amber-line) bg-(--amber-soft) px-2.5 py-1 active:opacity-80"
                  >
                    <Text class="text-xs font-semibold text-(--amber-ink)">{`# ${tag.name}`}</Text>
                    <Text class="text-sm font-bold text-(--amber-ink)">×</Text>
                  </View>
                );
              }}
            </Each>
            <If when={!hasSelectedTags()}>
              <Text
                testID="discover-active-filters"
                class="text-xs font-semibold text-(--amber-ink)"
              >
                {discoverActiveFilterLabel(
                  props.filterState().type,
                  props.filterState().tagIds,
                  props.tags(),
                ) ?? ""}
              </Text>
            </If>
          </Scroll>
          <View
            testID="filter-clear"
            role="button"
            accessibilityLabel="清除筛选"
            onPress={props.onClearFilters}
            class="min-h-8 shrink-0 items-center justify-center rounded-full px-2.5 active:bg-(--amber-soft)"
          >
            <Text class="text-xs font-semibold text-(--amber-ink)">清除</Text>
          </View>
        </View>
      </If>
    );
  }

  function discoverFilters() {
    return (
      <View testID="discover-filters" class="gap-2">
        {discoverTypeRow()}
        {selectedTagsRow()}
      </View>
    );
  }

  const useTwoColumns = (): boolean => props.wideGrid?.() ?? false;

  return (
    <View class="gap-3">
      <View class="gap-1">
        <View class="flex-row items-center justify-between gap-2">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            发现 · 近期可加入
          </Text>
          <If when={!props.loading() && props.error() === null && props.items().length >= 2}>
            <View
              testID="discover-random-pick"
              role="button"
              accessibilityLabel="随便逛逛，随机打开一场活动"
              onPress={pulseAndPickRandom}
              style={{ transform: [{ scale: diceScale }] }}
              class="min-h-8 shrink-0 flex-row items-center gap-1 rounded-full border border-(--amber-line) bg-(--amber-soft) px-2.5 py-0.5 hover:border-primary active:opacity-80"
            >
              <Text class="text-xs">🎲</Text>
              <Text class="text-xs font-semibold text-(--amber-ink)">随便逛逛</Text>
            </View>
          </If>
        </View>
        <Text
          role="header"
          accessibilityLevel={1}
          class="text-2xl font-extrabold tracking-tight text-foreground"
        >
          想出门，和谁一起去？
        </Text>
        <Text testID="discover-summary" class="text-xs text-muted-foreground">
          {`${props.cityName()} · ${props.items().length} 个活动可加入`}
        </Text>
      </View>
      <If when={hasSelectedTags()}>
        <Text testID="discover-active-filters" class="text-xs font-semibold text-(--amber-ink)">
          {discoverActiveFilterLabel(
            props.filterState().type,
            props.filterState().tagIds,
            props.tags(),
          ) ?? ""}
        </Text>
      </If>
      {discoverFilters()}

      <If when={props.loading()}>
        <CardSkeletonList testID="discover-loading" label="正在发现附近的活动…" count={3} />
      </If>

      <If when={!props.loading() && props.error() !== null}>
        <Text testID="discover-error" class="text-base text-destructive">
          {props.error() ?? ""}
        </Text>
        <View
          testID="discover-retry"
          role="button"
          onPress={props.onRetry}
          class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-base font-semibold text-(--ink-2)">重试</Text>
        </View>
      </If>

      <If when={!props.loading() && props.error() === null && props.items().length === 0}>
        <View
          testID="discover-empty"
          class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
        >
          <Text class="text-base font-bold text-foreground">{ACTION_COPY.discoverEmptyTitle}</Text>
          <Text class="text-sm text-muted-foreground">{ACTION_COPY.discoverEmptyBody}</Text>
          <If when={hasDiscoverFilters()}>
            <View
              testID="discover-clear-filters"
              role="button"
              onPress={props.onClearFilters}
              class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">
                {ACTION_COPY.discoverClearFilters}
              </Text>
            </View>
          </If>
        </View>
      </If>

      <If when={!props.loading() && props.error() === null && props.items().length > 0}>
        <If when={useTwoColumns()}>
          <View testID="discover-grid" role="list" class="gap-3">
            <Each of={chunkIntoPairs(props.items())} key={(row) => row.key}>
              {(row) => {
                const pair = row();
                return (
                  <View class="flex-row gap-3">
                    <View class="min-w-0 flex-1">
                      <ActivityCard
                        item={() => pair.left}
                        selected={() => props.selectedId() === pair.left.id}
                        compact={() => true}
                        onPress={props.onPressActivity}
                      />
                    </View>
                    <View class="min-w-0 flex-1">
                      <If when={pair.right !== null}>
                        <ActivityCard
                          item={() => pair.right!}
                          selected={() => props.selectedId() === pair.right!.id}
                          compact={() => true}
                          onPress={props.onPressActivity}
                        />
                      </If>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
        <If when={!useTwoColumns()}>
          <View role="list" class="gap-3">
            <Each of={props.items()} key={(entry) => entry.id}>
              {(entry) => {
                return (
                  <ActivityCard
                    item={entry}
                    selected={() => props.selectedId() === entry().id}
                    onPress={props.onPressActivity}
                  />
                );
              }}
            </Each>
          </View>
        </If>
        <If when={props.cursor() !== null}>
          <View
            testID="discover-load-more"
            role="button"
            accessibilityState={{ disabled: props.loadingMore() }}
            onPress={() => {
              if (!props.loadingMore()) props.onLoadMore();
            }}
            class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 hover:border-(--amber-line) active:bg-(--amber-soft)"
          >
            {props.loadingMore() ? (
              <InlineLoader label="正在加载更多活动…" />
            ) : (
              <Text class="text-sm font-semibold text-(--ink-2)">
                {ACTION_COPY.discoverLoadMore}
              </Text>
            )}
          </View>
        </If>
        <If when={props.cursor() === null}>
          <Text testID="discover-end" class="text-center text-xs text-muted-foreground">
            {ACTION_COPY.discoverEnd}
          </Text>
        </If>
      </If>
    </View>
  );
}

interface DiscoverTagSheetProps {
  narrow: () => boolean;
  tags: () => Tag[];
  draft: () => string[];
  filterTagIds: () => string[];
  resultCount: () => number;
  onClose: () => void;
  onToggleDraft: (id: string) => void;
  onResetDraft: () => void;
  onConfirm: () => void;
}

export function DiscoverTagSheet(props: DiscoverTagSheetProps) {
  return (
    <Dialog
      testID="tag-sheet"
      open={true}
      role="dialog"
      accessibilityLabel="选择标签"
      onOpenChange={(event) => {
        if (!event.open) props.onClose();
      }}
      class={
        props.narrow()
          ? "mt-auto w-full flex-col gap-0 overflow-hidden rounded-t-(--radius-panel) bg-card shadow-panel"
          : "mx-auto my-auto w-full max-w-[480px] flex-col gap-0 overflow-hidden rounded-(--radius-panel) bg-card shadow-panel"
      }
      style={{ maxHeight: Math.round(windowSize().height * (props.narrow() ? 0.78 : 0.85)) }}
      backdropTestID="tag-sheet-backdrop"
      backdropClass="bg-(--overlay)"
    >
      <View class="flex-row items-start justify-between gap-3 px-5 pb-3 pt-4">
        <View class="flex-1 gap-1">
          <Text
            testID="tag-sheet-title"
            role="header"
            accessibilityLevel={1}
            class="text-xl font-extrabold tracking-tight text-foreground"
          >
            今天想怎么出门？
          </Text>
          <Text class="text-sm text-muted-foreground">
            挑几个今天想玩的，会帮你找出同时符合的场次。
          </Text>
        </View>
        <View
          testID="tag-sheet-close"
          role="button"
          accessibilityLabel="关闭标签选择"
          onPress={props.onClose}
          class="h-10 w-10 shrink-0 items-center justify-center rounded-full active:bg-(--amber-soft)"
        >
          <CloseIcon />
        </View>
      </View>
      <Scroll
        testID="tag-sheet-scroll"
        style={{
          maxHeight: Math.max(
            200,
            Math.round(windowSize().height * (props.narrow() ? 0.78 : 0.85)) - 180,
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
                      const tag = tagEntry();
                      return (
                        <View
                          testID={`tag-option-${tag.id}`}
                          role="button"
                          accessibilityLabel={`# ${tag.name}`}
                          accessibilityState={{
                            selected: props.draft().includes(tag.id),
                          }}
                          onPress={() => props.onToggleDraft(tag.id)}
                          class={
                            props.draft().includes(tag.id)
                              ? "min-h-10 flex-row items-center gap-1 rounded-(--radius-chip) bg-primary px-3 py-1.5"
                              : `min-h-10 flex-row items-center gap-1 rounded-(--radius-chip) border px-3 py-1.5 ${tone.chip}`
                          }
                        >
                          <Text
                            class={
                              props.draft().includes(tag.id)
                                ? "text-xs font-semibold text-primary-foreground"
                                : `text-xs ${tone.text}`
                            }
                          >
                            {`# ${tag.name}`}
                          </Text>
                          <If when={props.draft().includes(tag.id)}>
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
          testID="tag-sheet-reset"
          role="button"
          accessibilityState={{ disabled: props.draft().length === 0 }}
          onPress={props.onResetDraft}
          class="min-h-11 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">重置</Text>
        </View>
        <View
          testID="tag-sheet-confirm"
          role="button"
          onPress={props.onConfirm}
          class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-4 shadow-amber active:bg-(--amber-deep)"
        >
          <Text class="text-sm font-bold text-primary-foreground">
            {discoverTagSheetConfirmLabel(props.draft(), props.filterTagIds(), props.resultCount())}
          </Text>
        </View>
      </View>
    </Dialog>
  );
}
