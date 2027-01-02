import { Text, token, View } from "nsh";
import { PlaceCover } from "../appearance/warm-ui";
import { CardSkeletonList } from "../motion";
import {
  activityTimeRange,
  tripCalendarParts,
  tripCountdownLabel,
  tripDateLabel,
} from "../core/format";
import { TRIPS_COPY, lifecycleLabel } from "../core/messages";
import type { ActivityDetail } from "../core/types";
import type { TripsStore } from "../stores/trips";
import { CalendarIcon, ChatBubbleIcon, ClockIcon, PencilIcon, PinIcon, UsersIcon } from "./icons";

function tripStatusText(item: ActivityDetail): string {
  const role = item.viewer?.role ?? "none";
  const lifecycle = item.lifecycle;
  if (role === "host") {
    if (lifecycle === "pending_confirmation") return TRIPS_COPY.roleHostPending;
    return `${TRIPS_COPY.roleHostPrefix}${lifecycleLabel(lifecycle)}`;
  }
  if (role === "member") {
    if (lifecycle === "pending_confirmation") return TRIPS_COPY.statusJoined;
    return `${TRIPS_COPY.statusJoinedPrefix}${lifecycleLabel(lifecycle)}`;
  }
  if (role === "former_member") return TRIPS_COPY.formerMember;
  return lifecycleLabel(lifecycle);
}

function statusPillClasses(item: ActivityDetail): { bg: string; text: string } {
  if (item.lifecycle === "confirmed" || item.lifecycle === "in_progress") {
    return { bg: "bg-(--green-soft)", text: "text-(--green)" };
  }
  if (item.lifecycle === "pending_confirmation") {
    return { bg: "bg-(--pink)", text: "text-(--pink-ink)" };
  }
  return { bg: "bg-muted", text: "text-muted-foreground" };
}

function chunkIntoPairs(items: ActivityDetail[]): Array<{ key: string; pair: ActivityDetail[] }> {
  const rows: Array<{ key: string; pair: ActivityDetail[] }> = [];
  for (let i = 0; i < items.length; i += 2) {
    const first = items[i];
    if (!first) continue;
    const second = items[i + 1];
    rows.push({
      key: second ? `${first.id}:${second.id}` : first.id,
      pair: second ? [first, second] : [first],
    });
  }
  return rows;
}

function TripAnchor(props: { item: () => ActivityDetail; timezone: () => string }) {
  const item = () => props.item();
  const cover = () => item().primary_location.cover_image;
  const cal = () => tripCalendarParts(item().starts_at, props.timezone());

  return (
    <View class="shrink-0">
      <If when={cover() !== null}>
        <PlaceCover
          place={{
            id: item().primary_location.id,
            name: item().primary_location.name,
            images: cover() !== null ? [cover() as string] : [],
          }}
          style={{
            width: 78,
            height: 92,
            borderWidth: 1,
            borderColor: token("border"),
          }}
          monogramSize={36}
          decorSize={52}
          radius={14}
        />
      </If>
      <If when={cover() === null}>
        <View
          class="items-center justify-center gap-0.5 rounded-[14px] border border-(--amber-line) bg-(--amber-soft)"
          style={{ width: 78, height: 92 }}
        >
          <Text class="text-xs font-semibold text-(--amber-ink)">{cal()?.month ?? ""}</Text>
          <Text class="text-2xl font-extrabold leading-none text-foreground">
            {cal()?.day ?? ""}
          </Text>
          <Text class="text-xs font-medium text-(--ink-2)">{cal()?.weekday ?? ""}</Text>
        </View>
      </If>
    </View>
  );
}

function TripCard(props: {
  item: () => ActivityDetail;
  featured: () => boolean;
  upcoming: () => boolean;
  onPress: (id: string) => void;
  onOpenConversation?: (conversationId: string) => void;
  onEditActivity?: (id: string) => void;
  now: () => number;
}) {
  const item = (): ActivityDetail => props.item();
  const timezone = (): string => item().timezone || "Asia/Shanghai";
  const statusStyle = () => statusPillClasses(item());
  const countdown = () =>
    props.upcoming()
      ? tripCountdownLabel(item().starts_at, item().ends_at, props.now(), timezone())
      : null;
  const hostPending = () =>
    item().viewer?.role === "host" && item().lifecycle === "pending_confirmation";
  const canChat = () =>
    Boolean(
      item().viewer?.can_read_group &&
        item().viewer?.conversation_id &&
        props.onOpenConversation !== undefined,
    );
  const canEdit = () => Boolean(item().viewer?.can_edit && props.onEditActivity !== undefined);
  const hasFooter = () => hostPending() || canChat() || canEdit();

  return (
    <View
      class={
        props.featured()
          ? "flex-1 justify-between overflow-hidden rounded-(--radius-card) border border-(--amber-line) bg-card shadow-card hover:border-(--amber-deep)"
          : "flex-1 justify-between overflow-hidden rounded-(--radius-card) border border-border bg-card shadow-card hover:border-(--amber-line)"
      }
    >
      <View
        testID={`trip-item-${item().id}`}
        role="button"
        onPress={() => props.onPress(item().id)}
        class="flex-1 flex-row gap-3 p-3.5 active:opacity-85"
      >
        <TripAnchor item={item} timezone={timezone} />
        <View class="min-w-0 flex-1 gap-1.5">
          <View class="flex-row flex-wrap items-center gap-1.5">
            <If when={countdown() !== null}>
              <View
                testID={`trip-countdown-${item().id}`}
                class={
                  countdown()?.tone === "green"
                    ? "rounded-(--radius-chip) bg-(--green-soft) px-2 py-0.5"
                    : countdown()?.tone === "amber"
                      ? "rounded-(--radius-chip) bg-primary px-2 py-0.5"
                      : "rounded-(--radius-chip) bg-(--amber-soft) px-2 py-0.5"
                }
              >
                <Text
                  class={
                    countdown()?.tone === "green"
                      ? "text-xs font-bold text-(--green)"
                      : countdown()?.tone === "amber"
                        ? "text-xs font-bold text-primary-foreground"
                        : "text-xs font-semibold text-(--amber-ink)"
                  }
                >
                  {countdown()?.text ?? ""}
                </Text>
              </View>
            </If>
            <Text
              testID={`trip-date-${item().id}`}
              class="text-xs font-medium text-muted-foreground"
            >
              {tripDateLabel(item().starts_at, timezone(), props.now())}
            </Text>
          </View>

          <Text
            testID={`trip-title-${item().id}`}
            style={{ numberOfLines: 2, textOverflow: "ellipsis" }}
            class="text-base font-bold leading-snug text-foreground"
          >
            {item().title}
          </Text>

          <View class="gap-1">
            <View class="flex-row items-center gap-1.5">
              <ClockIcon />
              <Text class="text-xs font-medium text-(--ink-2)">
                {activityTimeRange(item().starts_at, item().ends_at, timezone())}
              </Text>
            </View>
            <View class="min-w-0 flex-row items-center gap-1.5">
              <PinIcon />
              <Text
                style={{ flex: 1, minWidth: 0, numberOfLines: 1, textOverflow: "ellipsis" }}
                class="text-xs text-muted-foreground"
              >
                {item().primary_location.name}
              </Text>
            </View>
            <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <View class="flex-row items-center gap-1.5">
                <UsersIcon />
                <Text class="text-xs text-muted-foreground">
                  {`${item().going_count}/${item().capacity} 人`}
                </Text>
              </View>
              <View class={`self-start rounded-(--radius-chip) px-2.5 py-0.5 ${statusStyle().bg}`}>
                <Text
                  testID={`trip-status-${item().id}`}
                  class={`text-xs font-semibold ${statusStyle().text}`}
                >
                  {tripStatusText(item())}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      <If when={hasFooter()}>
        <View class="flex-row items-center justify-between gap-2 border-t border-(--line-2) bg-muted/40 px-3.5 py-2">
          <View class="flex-row items-center gap-2">
            <If when={hostPending()}>
              <View
                testID={`trip-confirm-hint-${item().id}`}
                role="button"
                onPress={() => props.onPress(item().id)}
                class="min-h-8 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-2.5 py-1 active:opacity-80"
              >
                <Text class="text-xs font-bold text-(--amber-ink)">待确认出发</Text>
              </View>
            </If>
          </View>
          <View class="flex-row items-center gap-2">
            <If when={canEdit()}>
              <View
                testID={`trip-edit-${item().id}`}
                role="button"
                onPress={() => props.onEditActivity?.(item().id)}
                class="min-h-9 flex-row items-center gap-1.5 rounded-(--radius-chip) border border-border bg-card px-3 py-1.5 active:bg-(--amber-soft)"
              >
                <PencilIcon />
                <Text class="text-xs font-semibold text-(--ink-2)">编辑</Text>
              </View>
            </If>
            <If when={canChat()}>
              <View
                testID={`trip-chat-${item().id}`}
                role="button"
                onPress={() => {
                  const conversationId = item().viewer?.conversation_id;
                  if (conversationId) props.onOpenConversation?.(conversationId);
                }}
                class="min-h-9 flex-row items-center gap-1.5 rounded-(--radius-chip) border border-border bg-card px-3 py-1.5 active:bg-(--amber-soft)"
              >
                <ChatBubbleIcon />
                <Text class="text-xs font-semibold text-foreground">群聊</Text>
              </View>
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}

export interface TripsScreenProps {
  trips: TripsStore;
  onNewActivity: () => void;
  onOpenDiscover: () => void;
  onPressActivity: (id: string) => void;
  onOpenConversation?: (conversationId: string) => void;
  onEditActivity?: (id: string) => void;
  narrow?: () => boolean;
  now: () => number;
}

export function TripsScreen(props: TripsScreenProps) {
  const past = (): boolean => props.trips.when() === "past";
  const items = (): ActivityDetail[] => props.trips.items();
  const tripsRole = () => props.trips.role();
  const tripsLoading = () => props.trips.loading();
  const tripsLoadingMore = () => props.trips.loadingMore();
  const tripsError = () => props.trips.error();
  const tripsCursor = () => props.trips.cursor();
  const isNarrow = () => props.narrow?.() ?? true;

  const soonestUpcomingId = (): string | null => {
    if (past() || items().length === 0) return null;
    const nowMs = props.now();
    let best: ActivityDetail | null = null;
    let bestMs = Number.POSITIVE_INFINITY;
    for (const item of items()) {
      const start = Date.parse(item.starts_at);
      const end = Date.parse(item.ends_at);
      if (Number.isFinite(end) && end < nowMs) continue;
      if (Number.isFinite(start) && start < bestMs) {
        bestMs = start;
        best = item;
      }
    }
    return best?.id ?? null;
  };

  return (
    <View class="gap-4 pb-6">
      {/* Compact Header with inline Primary Action */}
      <View class="flex-row items-end justify-between gap-3">
        <View class="gap-1">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {past() ? TRIPS_COPY.eyebrowPast : TRIPS_COPY.eyebrowUpcoming}
          </Text>
          <Text
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {TRIPS_COPY.title}
          </Text>
        </View>
        <View
          testID="new-activity"
          role="button"
          onPress={props.onNewActivity}
          class="min-h-11 shrink-0 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
        >
          <Text class="text-sm font-bold text-primary-foreground">{TRIPS_COPY.newActivity}</Text>
        </View>
      </View>

      {/* Tiered Filter Bar: Elevated Segmented Control + Lightweight Role Pills */}
      <View class={isNarrow() ? "gap-2.5" : "flex-row items-center justify-between gap-3"}>
        <View
          class={
            isNarrow()
              ? "flex-row rounded-full bg-muted p-1"
              : "w-[260px] flex-row rounded-full bg-muted p-1"
          }
        >
          <View
            testID="trips-tab-upcoming"
            role="tab"
            accessibilityState={{ selected: !past() }}
            onPress={() => props.trips.setWhen("upcoming")}
            class={
              !past()
                ? "min-h-10 flex-1 items-center justify-center rounded-full bg-card px-3 py-1.5 shadow-card"
                : "min-h-10 flex-1 items-center justify-center rounded-full px-3 py-1.5 active:opacity-75"
            }
          >
            <Text
              class={
                !past()
                  ? "text-sm font-bold text-foreground"
                  : "text-sm font-medium text-muted-foreground"
              }
            >
              {TRIPS_COPY.tabUpcoming}
            </Text>
          </View>
          <View
            testID="trips-tab-past"
            role="tab"
            accessibilityState={{ selected: past() }}
            onPress={() => props.trips.setWhen("past")}
            class={
              past()
                ? "min-h-10 flex-1 items-center justify-center rounded-full bg-card px-3 py-1.5 shadow-card"
                : "min-h-10 flex-1 items-center justify-center rounded-full px-3 py-1.5 active:opacity-75"
            }
          >
            <Text
              class={
                past()
                  ? "text-sm font-bold text-foreground"
                  : "text-sm font-medium text-muted-foreground"
              }
            >
              {TRIPS_COPY.tabPast}
            </Text>
          </View>
        </View>

        <View class="flex-row flex-wrap items-center gap-2">
          <View
            testID="trips-filter-all"
            role="button"
            accessibilityState={{ selected: tripsRole() === null }}
            onPress={() => props.trips.setRole(null)}
            class={
              tripsRole() === null
                ? "min-h-9 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-1.5"
                : "min-h-9 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3.5 py-1.5 active:bg-(--amber-soft)"
            }
          >
            <Text
              class={
                tripsRole() === null
                  ? "text-xs font-bold text-(--amber-ink)"
                  : "text-xs font-medium text-(--ink-2)"
              }
            >
              {TRIPS_COPY.roleAll}
            </Text>
          </View>
          <View
            testID="trips-filter-joined"
            role="button"
            accessibilityState={{ selected: tripsRole() === "joined" }}
            onPress={() => props.trips.setRole("joined")}
            class={
              tripsRole() === "joined"
                ? "min-h-9 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-1.5"
                : "min-h-9 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3.5 py-1.5 active:bg-(--amber-soft)"
            }
          >
            <Text
              class={
                tripsRole() === "joined"
                  ? "text-xs font-bold text-(--amber-ink)"
                  : "text-xs font-medium text-(--ink-2)"
              }
            >
              {TRIPS_COPY.roleFilterJoined}
            </Text>
          </View>
          <View
            testID="trips-filter-hosted"
            role="button"
            accessibilityState={{ selected: tripsRole() === "hosted" }}
            onPress={() => props.trips.setRole("hosted")}
            class={
              tripsRole() === "hosted"
                ? "min-h-9 items-center justify-center rounded-(--radius-chip) border border-(--amber-line) bg-(--amber-soft) px-3.5 py-1.5"
                : "min-h-9 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3.5 py-1.5 active:bg-(--amber-soft)"
            }
          >
            <Text
              class={
                tripsRole() === "hosted"
                  ? "text-xs font-bold text-(--amber-ink)"
                  : "text-xs font-medium text-(--ink-2)"
              }
            >
              {TRIPS_COPY.roleFilterHosted}
            </Text>
          </View>
        </View>
      </View>

      <If when={tripsLoading() && items().length === 0}>
        <CardSkeletonList testID="trips-loading" label="正在整理你的行程…" count={2} />
      </If>

      <If when={tripsError() !== null && items().length === 0}>
        <View
          testID="trips-error"
          class="gap-3 rounded-(--radius-card) border border-destructive bg-card p-4 shadow-card"
        >
          <Text class="text-sm font-medium text-destructive">{tripsError() ?? ""}</Text>
          <View
            testID="trips-retry"
            role="button"
            onPress={() => void props.trips.reload()}
            class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{TRIPS_COPY.retry}</Text>
          </View>
        </View>
      </If>

      <If when={!tripsLoading() && tripsError() === null && items().length === 0}>
        <View
          testID="trips-empty"
          class="items-center gap-3 rounded-(--radius-card) border border-border bg-card px-5 py-8 shadow-card"
        >
          <View class="h-14 w-14 items-center justify-center rounded-full border border-(--amber-line) bg-(--amber-soft)">
            <CalendarIcon />
          </View>
          <View class="items-center gap-1">
            <Text class="text-center text-base font-extrabold text-foreground">
              {past() ? TRIPS_COPY.emptyPastTitle : TRIPS_COPY.emptyTitle}
            </Text>
            <Text class="max-w-[320px] text-center text-sm leading-relaxed text-muted-foreground">
              {past() ? TRIPS_COPY.emptyPastBody : TRIPS_COPY.emptyBody}
            </Text>
          </View>
          <If when={!past()}>
            <View class="mt-1 w-full max-w-[340px] flex-row gap-2.5">
              <View
                testID="trips-empty-discover"
                role="button"
                onPress={props.onOpenDiscover}
                class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
              >
                <Text class="text-sm font-semibold text-(--ink-2)">{TRIPS_COPY.emptyDiscover}</Text>
              </View>
              <View
                testID="trips-empty-publish"
                role="button"
                onPress={props.onNewActivity}
                class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-sm font-bold text-primary-foreground">
                  {TRIPS_COPY.emptyPublish}
                </Text>
              </View>
            </View>
          </If>
        </View>
      </If>

      <If when={items().length > 0}>
        <If when={!isNarrow()}>
          <View testID="trips-list" class="gap-3">
            <Each of={chunkIntoPairs(items())} key={(row) => row.key}>
              {(row) => (
                <View class="flex-row items-stretch gap-3">
                  <Each of={row().pair} key={(entry) => entry.id}>
                    {(entry) => (
                      <View class="min-w-0 flex-1 flex-col">
                        <TripCard
                          item={entry}
                          featured={() => entry().id === soonestUpcomingId()}
                          upcoming={() => !past()}
                          onPress={props.onPressActivity}
                          onOpenConversation={props.onOpenConversation}
                          onEditActivity={props.onEditActivity}
                          now={props.now}
                        />
                      </View>
                    )}
                  </Each>
                  <If when={row().pair.length === 1}>
                    <View class="min-w-0 flex-1" />
                  </If>
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={isNarrow()}>
          <View testID="trips-list" class="gap-3">
            <Each of={items()} key={(entry) => entry.id}>
              {(entry) => (
                <TripCard
                  item={entry}
                  featured={() => entry().id === soonestUpcomingId()}
                  upcoming={() => !past()}
                  onPress={props.onPressActivity}
                  onOpenConversation={props.onOpenConversation}
                  onEditActivity={props.onEditActivity}
                  now={props.now}
                />
              )}
            </Each>
          </View>
        </If>

        <If when={tripsError() !== null}>
          <View class="gap-2 rounded-(--radius-field) border border-destructive bg-card p-3">
            <Text class="text-sm text-destructive">{tripsError() ?? ""}</Text>
            <View
              testID="trips-load-more-retry"
              role="button"
              onPress={() => void props.trips.loadMore()}
              class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">{TRIPS_COPY.retry}</Text>
            </View>
          </View>
        </If>
        <If when={tripsCursor() !== null && tripsError() === null}>
          <View
            testID="trips-load-more"
            role="button"
            accessibilityState={{ disabled: tripsLoadingMore() }}
            onPress={() => void props.trips.loadMore()}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">
              {tripsLoadingMore() ? TRIPS_COPY.loadingMore : TRIPS_COPY.loadMore}
            </Text>
          </View>
        </If>
        <If when={tripsCursor() === null && tripsError() === null && !tripsLoadingMore()}>
          <Text testID="trips-end" class="py-1 text-center text-xs text-muted-foreground">
            {TRIPS_COPY.end}
          </Text>
        </If>
      </If>
    </View>
  );
}
