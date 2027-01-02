import { Text, View } from "nsh";
import { GoMateLoader } from "../motion";
import { activityDateLine, activityDateTime, activityTimeRange } from "../core/format";
import {
  noticeDetailBody,
  noticeDetailLead,
  noticeDetailTitle,
  noticeKindBadge,
  noticeRowSubtitle,
  noticeRowTitle,
  PHASE2_COPY,
} from "../core/messages";
import type { ActivityDetail, Notice } from "../core/types";
import type { Accessor } from "./access";

export interface NoticesListProps {
  notices: Accessor<Notice[]>;
  noticesFilter: Accessor<"all" | "unread">;
  setNoticesFilter: (filter: "all" | "unread") => void;
  noticesUnreadCount: Accessor<number>;
  noticesReadAllDone: Accessor<boolean>;
  noticesLoading: Accessor<boolean>;
  noticesError: Accessor<string | null>;
  noticesCursor: Accessor<string | null>;
  noticesLoadingMore: Accessor<boolean>;
  onBack: () => void;
  onReadAll: () => void;
  onRetry: () => void;
  onLoadMore: () => void;
  onOpenNotice: (id: string) => void;
}

export function NoticesList(props: NoticesListProps) {
  const filteredNotices = (): Notice[] =>
    props.noticesFilter() === "unread"
      ? props.notices().filter((item) => item.read_at === null)
      : props.notices();
  const items = () => filteredNotices();

  return (
    <View testID="notices-page" class="gap-4">
      <View
        testID="notices-back"
        role="button"
        onPress={props.onBack}
        class="min-h-11 self-start justify-center px-1"
      >
        <Text class="text-sm text-muted-foreground">{PHASE2_COPY.noticesBack}</Text>
      </View>
      <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
        {PHASE2_COPY.noticesEyebrow}
      </Text>
      <View class="flex-row items-center justify-between gap-2">
        <View class="flex-row items-center gap-2">
          <Text
            testID="notices-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.noticesTitle}
          </Text>
          <If when={props.noticesUnreadCount() > 0}>
            <View
              testID="notices-unread-count"
              class="min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5"
            >
              <Text class="text-xs font-semibold text-destructive-foreground">
                {String(props.noticesUnreadCount())}
              </Text>
            </View>
          </If>
        </View>
        <If when={props.noticesUnreadCount() > 0}>
          <View
            testID="notices-read-all"
            role="button"
            onPress={props.onReadAll}
            class="min-h-11 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.noticesReadAll}</Text>
          </View>
        </If>
      </View>
      <If when={props.noticesReadAllDone() && props.noticesUnreadCount() === 0}>
        <Text testID="notices-read-all-done" class="text-xs text-muted-foreground">
          {PHASE2_COPY.noticeReadAllDone}
        </Text>
      </If>
      <View class="flex-row gap-2">
        <View
          testID="notices-filter-all"
          role="tab"
          accessibilityState={{ selected: props.noticesFilter() === "all" }}
          onPress={() => props.setNoticesFilter("all")}
          class={
            props.noticesFilter() === "all"
              ? "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-3 py-2"
              : "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 py-2"
          }
        >
          <Text
            class={
              props.noticesFilter() === "all"
                ? "text-sm font-semibold text-primary-foreground"
                : "text-sm text-(--ink-2)"
            }
          >
            {PHASE2_COPY.noticesAll}
          </Text>
        </View>
        <View
          testID="notices-filter-unread"
          role="tab"
          accessibilityState={{ selected: props.noticesFilter() === "unread" }}
          onPress={() => props.setNoticesFilter("unread")}
          class={
            props.noticesFilter() === "unread"
              ? "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) bg-primary px-3 py-2"
              : "min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 py-2"
          }
        >
          <Text
            class={
              props.noticesFilter() === "unread"
                ? "text-sm font-semibold text-primary-foreground"
                : "text-sm text-(--ink-2)"
            }
          >
            {PHASE2_COPY.noticesUnread}
          </Text>
        </View>
      </View>

      <If when={props.noticesLoading() && props.notices().length === 0}>
        <GoMateLoader testID="notices-loading" label="正在读取通知…" compact />
      </If>
      <If when={props.noticesError() !== null}>
        <Text testID="notices-error" class="text-sm text-destructive">
          {props.noticesError() ?? ""}
        </Text>
        <View
          testID="notices-retry"
          role="button"
          onPress={props.onRetry}
          class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.retry}</Text>
        </View>
      </If>
      <If when={!props.noticesLoading() && props.noticesError() === null && items().length === 0}>
        <View
          testID="notices-empty"
          class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
        >
          <Text class="text-base font-bold text-foreground">
            {props.noticesFilter() === "unread"
              ? PHASE2_COPY.noticesUnread
              : PHASE2_COPY.noticesEmptyTitle}
          </Text>
          <Text class="text-sm text-muted-foreground">{PHASE2_COPY.noticesEmptyBody}</Text>
        </View>
      </If>

      <View role="list" class="gap-2">
        <Each of={items()} key={(entry) => entry.id}>
          {(entry) => {
            const item = entry();
            return (
              <View
                testID={`notice-${item.id}`}
                role="button"
                onPress={() => props.onOpenNotice(item.id)}
                class={
                  item.read_at === null
                    ? "flex-row items-start gap-3 rounded-(--radius-card) border border-border border-l-2 border-l-(--amber-line) bg-card p-4 shadow-card"
                    : "flex-row items-start gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
                }
              >
                <View class="h-9 w-9 items-center justify-center rounded-full bg-muted">
                  <Text class="text-sm font-semibold text-foreground">
                    {noticeKindBadge(item.kind)}
                  </Text>
                </View>
                <View class="flex-1 gap-1">
                  <View class="flex-row items-center gap-2">
                    <Text class="flex-1 text-base font-bold text-foreground">
                      {noticeRowTitle(item.kind)}
                    </Text>
                    <If when={item.read_at === null}>
                      <View
                        testID={`notice-unread-${item.id}`}
                        class="h-2 w-2 rounded-full bg-(--amber-deep)"
                      ></View>
                    </If>
                  </View>
                  <Text class="text-sm text-muted-foreground">
                    {`${item.activity.title} · ${noticeRowSubtitle(item.kind)}`}
                  </Text>
                </View>
              </View>
            );
          }}
        </Each>
      </View>

      <If when={props.noticesCursor() !== null}>
        <View
          testID="notices-load-more"
          role="button"
          accessibilityState={{ disabled: props.noticesLoadingMore() }}
          onPress={() => {
            if (!props.noticesLoadingMore()) props.onLoadMore();
          }}
          class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-sm font-semibold text-(--ink-2)">
            {props.noticesLoadingMore() ? PHASE2_COPY.loading : "加载更多"}
          </Text>
        </View>
      </If>
    </View>
  );
}

export interface NoticeDetailProps {
  narrow: Accessor<boolean>;
  noticeDetail: Accessor<Notice | null>;
  noticeActivity: Accessor<ActivityDetail | null>;
  noticeLoading: Accessor<boolean>;
  noticeError: Accessor<string | null>;
  now: () => number;
  onBack: () => void;
  onMarkRead: (item: Notice) => void;
  onOpenActivity: (id: string) => void;
}

export function NoticeDetail(props: NoticeDetailProps) {
  const item = () => props.noticeDetail();
  const live = () => props.noticeActivity();
  const snapshot = () => item()?.activity ?? null;
  const timezone = () => snapshot()?.timezone ?? "Asia/Shanghai";
  const startsAt = () => live()?.starts_at ?? snapshot()?.starts_at ?? "";
  const endsAt = () => live()?.ends_at ?? snapshot()?.ends_at ?? "";
  const locationName = () =>
    live()?.primary_location.name ?? snapshot()?.primary_location_name ?? "";
  const title = () => snapshot()?.title ?? "";
  const removed = () => item()?.kind === "member_removed";

  return (
    <View testID="notice-page" class="gap-4">
      <If when={props.noticeLoading()}>
        <Text testID="notice-loading" class="text-base text-muted-foreground">
          {PHASE2_COPY.loading}
        </Text>
      </If>
      <If when={!props.noticeLoading() && props.noticeError() !== null}>
        <Text testID="notice-error" class="text-base text-destructive">
          {props.noticeError() ?? ""}
        </Text>
        <View
          testID="notice-back"
          role="button"
          onPress={props.onBack}
          class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
        >
          <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.noticeBack}</Text>
        </View>
      </If>
      <If when={!props.noticeLoading() && props.noticeError() === null && item() !== null}>
        <If when={props.narrow()}>
          <View
            testID="notice-back"
            role="button"
            onPress={props.onBack}
            class="min-h-11 self-start justify-center px-1"
          >
            <Text class="text-sm text-muted-foreground">{PHASE2_COPY.noticeBack}</Text>
          </View>
        </If>
        <Text class="text-sm text-muted-foreground">
          {`正式通知　/　${activityDateTime(item()?.created_at ?? "", timezone(), props.now())}`}
        </Text>
        <Text
          testID="notice-title"
          role="header"
          accessibilityLevel={1}
          class="text-2xl font-extrabold tracking-tight text-foreground"
        >
          {noticeDetailTitle(item()?.kind ?? "")}
        </Text>
        <If when={removed() !== true}>
          <Text testID="notice-lead" class="text-base text-foreground">
            {noticeDetailLead(item()?.kind ?? "", title())}
          </Text>
          <Text testID="notice-body" class="text-base text-muted-foreground">
            {noticeDetailBody(item()?.kind ?? "")}
          </Text>
        </If>
        <View class="gap-1 rounded-(--radius-field) bg-muted p-4">
          <Text testID="notice-date" class="text-sm text-muted-foreground">
            {activityDateLine(startsAt(), timezone(), props.now())}
          </Text>
          <Text testID="notice-time" class="text-lg font-bold text-foreground">
            {activityTimeRange(startsAt(), endsAt(), timezone())}
          </Text>
          <View class="flex-row gap-2">
            <Text class="text-sm text-muted-foreground">主地点</Text>
            <Text testID="notice-location" class="flex-1 text-sm text-foreground">
              {locationName()}
            </Text>
          </View>
        </View>
        <If when={removed() === true}>
          <Text testID="notice-removed-note" class="text-base text-muted-foreground">
            {`${title()} · ${PHASE2_COPY.noticeRemovedDetail}`}
          </Text>
        </If>
        <If when={item()?.read_at === null}>
          <View
            testID="notice-mark-read"
            role="button"
            onPress={() => {
              const current = props.noticeDetail();
              if (current) props.onMarkRead(current);
            }}
            class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.noticeReadAction}</Text>
          </View>
        </If>
        <View
          testID="notice-open-activity"
          role="button"
          onPress={() => {
            const activityId = item()?.activity.id;
            if (activityId) props.onOpenActivity(activityId);
          }}
          class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
        >
          <Text class="text-base font-bold text-primary-foreground">
            {removed() ? PHASE2_COPY.viewPublicActivity : PHASE2_COPY.noticeOpenActivity}
          </Text>
        </View>
        <If when={removed() === true}>
          <View
            testID="notice-back-bottom"
            role="button"
            onPress={props.onBack}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.noticeBack}</Text>
          </View>
        </If>
      </If>
    </View>
  );
}
