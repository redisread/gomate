import { Text, token, View } from "nsh";
import { activityDateLine, activityDurationLabel, activityTimeRange } from "../core/format";
import {
  ACTION_COPY,
  actionCopy,
  activityStateCopy,
  activityTypeLabel,
  cannotJoinReason,
  lifecycleDescription,
  lifecycleLabel,
  PUBLISH_COPY,
  spotsLabel,
} from "../core/messages";
import { displayNickname, memberNickname } from "../profile/people";
import type { RouteInput } from "../navigation/routes";
import type { ActivityDetail, ActivityMember } from "../core/types";
import { PlaceCover, UserAvatar, WARM_PRESSABLE, warmFocusRing } from "../appearance/warm-ui";

function joinedStatusText(current: ActivityDetail): string {
  if (current.viewer?.role === "host") return "你是发起人";
  if (current.lifecycle === "pending_confirmation") return ACTION_COPY.memberPending;
  if (current.lifecycle === "confirmed") return "已加入，活动已成行";
  if (current.lifecycle === "in_progress") return "已加入，活动进行中";
  if (current.lifecycle === "ended") return "已加入，活动已结束";
  if (current.lifecycle === "cancelled") return "已加入，活动已取消";
  return "已加入";
}

function lifecycleTone(lifecycle: string): "pink" | "green" | "muted" {
  if (lifecycle === "pending_confirmation") return "pink";
  if (lifecycle === "confirmed" || lifecycle === "in_progress") return "green";
  return "muted";
}

function detailSpotsText(current: ActivityDetail): string {
  if (current.lifecycle === "pending_confirmation" && current.spots_left <= 0) {
    return `已满员 · ${current.going_count}/${current.capacity} 人`;
  }
  return spotsLabel(current.going_count, current.capacity, Math.max(0, current.spots_left));
}

export interface ActivityDetailScreenProps {
  narrowGuest: () => boolean;
  showBack: () => boolean;
  detail: () => ActivityDetail | null;
  loading: () => boolean;
  loadError: () => string | null;
  busy: () => boolean;
  pendingKind: () => string | null;
  actionError: () => string | null;
  notice: () => string | null;
  members: () => ActivityMember[];
  membersLoading: () => boolean;
  membersError: () => string | null;
  memberTipId: () => string | null;
  currentCityId: () => string | null;
  now: () => number;
  navigate: (input: RouteInput) => void;
  onBack: () => void;
  onRetry: () => void;
  onRetryMembers: () => void;
  onShare: () => void;
  onJoin: () => void;
  onConfirmActivity: () => void;
  onCancelActivity: () => void;
  onLeave: () => void;
  onRemoveMember: (userId: string, nickname: string) => void;
  onSetMemberTip: (userId: string | null) => void;
}

export function ActivityDetailContent(props: ActivityDetailScreenProps) {
  const current = (): ActivityDetail | null => props.detail();
  const viewer = () => (props.narrowGuest() ? null : (current()?.viewer ?? null));
  const lifecycle = (): string => current()?.lifecycle ?? "";
  const timezone = (): string => current()?.timezone ?? "Asia/Shanghai";
  const publicCanJoin = (): boolean => {
    const c = current();
    return (
      c !== null && c.lifecycle === "pending_confirmation" && c.recruitment_open && c.spots_left > 0
    );
  };
  const stateCopy = (): string | null => {
    const c = current();
    return c ? activityStateCopy(c.lifecycle, c.spots_left) : null;
  };
  const hasRemovableMembers = (): boolean => {
    const v = viewer();
    return v?.can_remove_members === true && members().some((entry) => entry.role === "member");
  };
  const spotsText = (): string => {
    const c = current();
    return c ? detailSpotsText(c) : "";
  };
  const joinedText = (): string => {
    const c = current();
    return c ? joinedStatusText(c) : "";
  };
  const descriptionText = (): string => {
    const c = current();
    return c && c.description.length > 0
      ? c.description
      : "发起人还没写活动说明，好奇的话可以先问问 TA。";
  };
  const cannotJoinText = (): string => {
    const c = current();
    if (!c) return "";
    return cannotJoinReason({
      spots_left: c.spots_left,
      recruitment_open: c.recruitment_open,
      lifecycle: c.lifecycle,
      viewer: c.viewer,
    });
  };
  const loading = () => props.loading();
  const loadError = () => props.loadError();
  const busy = () => props.busy();
  const pendingKind = () => props.pendingKind();
  const actionError = () => props.actionError();
  const notice = () => props.notice();
  const members = () => props.members();
  const membersLoading = () => props.membersLoading();
  const membersError = () => props.membersError();
  const memberTipId = () => props.memberTipId();
  const actionAreaPosition = (): "relative" | "sticky" => {
    const viewportWidth = (globalThis as { innerWidth?: unknown }).innerWidth;
    return typeof viewportWidth === "number" && viewportWidth >= 900 ? "sticky" : "relative";
  };
  // A long press keeps its tip after release; skip the press-up clear once.
  let longPressed: string | null = null;
  return (
    <View class="gap-5">
      <View class="min-h-11 flex-row items-center justify-between gap-3">
        <If when={props.showBack()}>
          <View
            testID="activity-back"
            role="button"
            onPress={props.onBack}
            class="min-h-11 min-w-11 items-center justify-center rounded-(--radius-chip) px-2 active:bg-(--amber-soft)"
            style={WARM_PRESSABLE}
            hoverStyle={{ backgroundColor: token("amber-soft") }}
            focusVisibleStyle={warmFocusRing()}
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{ACTION_COPY.back}</Text>
          </View>
        </If>
        <If when={!props.showBack()}>
          <View class="min-w-11" />
        </If>
        <If when={!props.narrowGuest() && !loading() && loadError() === null && current() !== null}>
          <View
            testID="share-activity"
            role="button"
            onPress={props.onShare}
            class="min-h-11 flex-row items-center rounded-(--radius-chip) px-3 py-1 active:bg-(--amber-soft)"
            style={WARM_PRESSABLE}
            hoverStyle={{ backgroundColor: token("amber-soft") }}
            focusVisibleStyle={warmFocusRing()}
          >
            <Text class="text-sm font-semibold text-(--amber-ink)">分享活动 ↗</Text>
          </View>
        </If>
      </View>
      <If when={loading()}>
        <Text testID="loading" class="text-base text-muted-foreground">
          加载中…
        </Text>
      </If>

      <If when={!loading() && loadError() !== null}>
        <Text testID="load-error" class="text-base text-destructive">
          {loadError() ?? ""}
        </Text>
        <View
          testID="activity-retry"
          role="button"
          onPress={props.onRetry}
          class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-2 active:bg-(--amber-soft)"
        >
          <Text class="text-base font-semibold text-(--ink-2)">重试</Text>
        </View>
      </If>

      <If when={!loading() && loadError() === null && current() !== null}>
        <View class="gap-3">
          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {`活动详情 / ${activityTypeLabel(current()?.type ?? "")}`}
          </Text>
          <Text
            testID="activity-title"
            role="header"
            accessibilityLevel={1}
            class="min-w-0 text-2xl font-extrabold tracking-tight text-foreground"
          >
            {current()?.title ?? ""}
          </Text>
          <View class="flex-row items-center gap-3 pt-1">
            <UserAvatar
              userId={null}
              avatarUrl={current()?.host.avatar_url}
              name={displayNickname(current()?.host.nickname, "发起人")}
              initial={displayNickname(current()?.host.nickname, "发起人").slice(0, 1)}
              sizeClass="h-10 w-10"
              textClass="text-sm font-bold text-primary-foreground"
            />
            <View class="min-w-0 flex-1 gap-0.5">
              <Text testID="activity-host" class="text-base font-bold text-foreground">
                {(() => {
                  const name = displayNickname(current()?.host.nickname, "");
                  return name.length > 0 ? `发起人　${name}` : "发起人";
                })()}
              </Text>
            </View>
          </View>
          <View class="flex-row flex-wrap items-center gap-2 pt-1">
            <View
              class={
                lifecycleTone(lifecycle()) === "pink"
                  ? "rounded-(--radius-chip) bg-(--pink) px-3 py-1"
                  : lifecycleTone(lifecycle()) === "green"
                    ? "rounded-(--radius-chip) bg-(--green-soft) px-3 py-1"
                    : "rounded-(--radius-chip) bg-muted px-3 py-1"
              }
            >
              <Text
                testID="activity-lifecycle"
                class={
                  lifecycleTone(lifecycle()) === "pink"
                    ? "text-xs font-semibold text-(--pink-ink)"
                    : lifecycleTone(lifecycle()) === "green"
                      ? "text-xs font-semibold text-(--green)"
                      : "text-xs font-semibold text-muted-foreground"
                }
              >
                {lifecycleLabel(lifecycle())}
              </Text>
            </View>
            <View
              testID={
                lifecycle() === "pending_confirmation" && (current()?.spots_left ?? 0) <= 0
                  ? "activity-full-badge"
                  : undefined
              }
              class={
                lifecycle() === "pending_confirmation" &&
                (current()?.spots_left ?? 0) > 0 &&
                current()?.recruitment_open === true
                  ? "rounded-(--radius-chip) bg-(--pink) px-3 py-1"
                  : lifecycle() === "pending_confirmation" && (current()?.spots_left ?? 0) <= 0
                    ? "rounded-(--radius-chip) bg-(--amber-soft) px-3 py-1"
                    : "rounded-(--radius-chip) bg-muted px-3 py-1"
              }
            >
              <Text
                testID="activity-spots"
                class={
                  lifecycle() === "pending_confirmation" &&
                  (current()?.spots_left ?? 0) > 0 &&
                  current()?.recruitment_open === true
                    ? "text-xs font-semibold text-(--pink-ink)"
                    : lifecycle() === "pending_confirmation" && (current()?.spots_left ?? 0) <= 0
                      ? "text-xs font-semibold text-(--amber-ink)"
                      : "text-xs font-semibold text-muted-foreground"
                }
              >
                {spotsText()}
              </Text>
            </View>
          </View>
          <If when={lifecycleDescription(lifecycle()).length > 0}>
            <Text testID="activity-lifecycle-note" class="text-sm text-muted-foreground">
              {lifecycleDescription(lifecycle())}
            </Text>
          </If>
        </View>

        <View class="gap-4 pt-2">
          <View class="flex-row gap-3">
            <Text class="w-6 text-xl text-(--amber-ink)">◷</Text>
            <View class="min-w-0 flex-1 gap-1">
              <Text class="text-xs font-semibold text-muted-foreground">时间</Text>
              <View class="flex-row flex-wrap items-baseline gap-2">
                <Text testID="activity-date" class="text-sm text-(--ink-2)">
                  {activityDateLine(current()?.starts_at ?? "", timezone(), props.now())}
                </Text>
                <Text testID="activity-time" class="text-lg font-extrabold text-foreground">
                  {activityTimeRange(
                    current()?.starts_at ?? "",
                    current()?.ends_at ?? "",
                    timezone(),
                  )}
                </Text>
                <If
                  when={
                    activityDurationLabel(current()?.starts_at ?? "", current()?.ends_at ?? "")
                      .length > 0
                  }
                >
                  <Text testID="activity-duration" class="text-xs text-muted-foreground">
                    {activityDurationLabel(current()?.starts_at ?? "", current()?.ends_at ?? "")}
                  </Text>
                </If>
              </View>
            </View>
          </View>

          <View class="flex-row gap-3">
            <Text class="w-6 text-xl text-(--amber-ink)">⌖</Text>
            <View class="min-w-0 flex-1 gap-1">
              <Text class="text-xs font-semibold text-muted-foreground">地点</Text>
              <View
                testID="activity-location-link"
                role="button"
                accessibilityLabel={`查看地点：${current()?.primary_location.name ?? ""}`}
                onPress={() => {
                  const id = current()?.primary_location.id;
                  if (id) props.navigate({ name: "place", id });
                }}
                class="min-h-14 flex-row items-center gap-3 rounded-(--radius-field) px-1 py-2 active:bg-(--amber-soft)"
                style={WARM_PRESSABLE}
                hoverStyle={{ backgroundColor: token("amber-soft") }}
                focusVisibleStyle={warmFocusRing()}
              >
                <PlaceCover
                  testID="activity-location-cover"
                  place={() => {
                    const location = current()?.primary_location;
                    return {
                      id: location?.id ?? "",
                      name: location?.name ?? "",
                      images: location?.cover_image ? [location.cover_image] : [],
                    };
                  }}
                  compact={true}
                  style={{
                    width: 44,
                    height: 44,
                    flexShrink: 0,
                    borderWidth: 1,
                    borderColor: token("border"),
                  }}
                  radius={10}
                  monogramSize={22}
                  decorSize={36}
                />
                <View class="min-w-0 flex-1 gap-0.5">
                  <Text
                    testID="activity-location"
                    style={{ numberOfLines: 1, textOverflow: "ellipsis" }}
                    class="text-[15px] font-bold text-foreground"
                  >
                    {current()?.primary_location.name ?? ""}
                  </Text>
                  <If when={(current()?.primary_location.address ?? "").length > 0}>
                    <Text
                      testID="activity-address"
                      style={{ numberOfLines: 1, textOverflow: "ellipsis" }}
                      class="text-xs text-muted-foreground"
                    >
                      {current()?.primary_location.address ?? ""}
                    </Text>
                  </If>
                </View>
                <Text class="shrink-0 text-[13px] font-semibold text-(--amber-ink)">查看 ›</Text>
              </View>
            </View>
          </View>

          <View class="flex-row gap-3">
            <Text class="w-6 text-xl text-(--amber-ink)">♙</Text>
            <View class="min-w-0 flex-1 gap-1">
              <Text class="text-xs font-semibold text-muted-foreground">人数</Text>
              <View class="flex-row flex-wrap items-baseline gap-2">
                <Text testID="activity-going" class="text-base font-bold text-foreground">
                  {`${current()?.going_count ?? 0} / ${current()?.capacity ?? 0} 人同行`}
                </Text>
                <Text class="text-xs text-muted-foreground">{spotsText()}</Text>
              </View>
            </View>
          </View>
        </View>

        <View class="gap-2">
          <Text class="text-base font-bold text-foreground">{PUBLISH_COPY.descriptionLabel}</Text>
          <Text testID="activity-description" class="text-base leading-relaxed text-(--ink-2)">
            {descriptionText()}
          </Text>
          <If when={(current()?.tags ?? []).length > 0}>
            <View class="flex-row flex-wrap gap-2 pt-1">
              <Each of={current()?.tags ?? []} key={(entry) => entry.id}>
                {(entry) => (
                  <View class="rounded-(--radius-chip) border border-border bg-card px-3 py-1">
                    <Text class="text-xs text-(--ink-2)">{entry().name}</Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </View>

        <If when={viewer()?.can_view_members === true}>
          <View class="gap-4">
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-base font-bold text-foreground">{ACTION_COPY.membersTitle}</Text>
              <If when={members().length > 0}>
                <Text class="text-xs text-muted-foreground">{`${members().length} 人`}</Text>
              </If>
            </View>
            <If when={membersLoading() && members().length === 0}>
              <Text testID="members-loading" class="text-sm text-muted-foreground">
                加载中…
              </Text>
            </If>
            <If when={membersError() !== null}>
              <Text testID="members-error" class="text-sm text-destructive">
                {membersError() ?? ""}
              </Text>
              <View
                testID="members-retry"
                role="button"
                onPress={props.onRetryMembers}
                class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
              >
                <Text class="text-sm font-semibold text-(--ink-2)">重试</Text>
              </View>
            </If>
            <If when={members().length > 0}>
              <View role="list" class="flex-row flex-wrap items-center gap-2 pt-1">
                <Each of={members()} key={(entry) => entry.user_id}>
                  {(entry) => {
                    const member = entry();
                    const name = memberNickname(member);
                    const label =
                      member.role === "host" ? `${name} · ${ACTION_COPY.hostRole}` : name;
                    const removable =
                      viewer()?.can_remove_members === true && member.role === "member";
                    return (
                      <View style={{ position: "relative" }}>
                        <If when={memberTipId() === member.user_id}>
                          <View
                            style={{
                              position: "absolute",
                              top: -32,
                              left: -56,
                              right: -56,
                              alignItems: "center",
                              pointerEvents: "none",
                              zIndex: 30,
                            }}
                          >
                            <View
                              testID={`member-tip-${member.user_id}`}
                              class="rounded-(--radius-chip) bg-foreground px-2.5 py-1 shadow-card"
                            >
                              <Text class="text-xs font-semibold text-background">{label}</Text>
                            </View>
                          </View>
                        </If>
                        <View
                          testID={`member-${member.user_id}`}
                          role={removable ? "button" : undefined}
                          accessibilityLabel={label}
                          onPress={() => {
                            if (removable) {
                              props.onSetMemberTip(null);
                              props.onRemoveMember(member.user_id, name);
                            } else {
                              props.onSetMemberTip(
                                memberTipId() === member.user_id ? null : member.user_id,
                              );
                            }
                          }}
                          onMouseEnter={() => props.onSetMemberTip(member.user_id)}
                          onMouseLeave={() => {
                            if (memberTipId() === member.user_id) props.onSetMemberTip(null);
                          }}
                          onPressUp={() => {
                            if (longPressed === member.user_id) {
                              longPressed = null;
                              return;
                            }
                            if (memberTipId() === member.user_id) props.onSetMemberTip(null);
                          }}
                          onLongPress={() => {
                            longPressed = member.user_id;
                            props.onSetMemberTip(member.user_id);
                          }}
                          onFocusIn={() => props.onSetMemberTip(member.user_id)}
                          onFocusOut={() => {
                            if (memberTipId() === member.user_id) props.onSetMemberTip(null);
                          }}
                          class={
                            member.role === "host"
                              ? "rounded-full border-2 border-(--amber-line) bg-card p-[3px] active:opacity-80"
                              : "rounded-full border-2 border-border bg-card p-[3px] active:opacity-80"
                          }
                        >
                          <UserAvatar
                            userId={member.user_id}
                            avatarUrl={member.avatar_url}
                            name={name}
                            initial={name.slice(0, 1)}
                            sizeClass="h-9 w-9"
                            textClass="text-sm font-semibold text-foreground"
                          />
                        </View>
                      </View>
                    );
                  }}
                </Each>
              </View>
              <If when={hasRemovableMembers()}>
                <Text class="text-xs text-muted-foreground">
                  按住或悬停头像看名字 · 点成员头像可管理
                </Text>
              </If>
            </If>
          </View>
        </If>

        <View
          class="gap-3"
          style={{
            position: actionAreaPosition(),
            bottom: 0,
            zIndex: 20,
            backgroundColor: token("background"),
            paddingTop: 12,
            paddingBottom: 4,
            borderTopWidth: 1,
            borderTopColor: token("line-2"),
          }}
        >
          <If when={notice() !== null}>
            <View class="rounded-(--radius-field) border border-(--amber-border) bg-(--amber-soft) px-3 py-2">
              <Text testID="notice" class="text-sm font-medium text-(--amber-ink)">
                {notice() ?? ""}
              </Text>
            </View>
          </If>
          <If when={actionError() !== null}>
            <View class="rounded-(--radius-field) border border-(--pink) bg-(--pink) px-3 py-2">
              <Text testID="action-error" class="text-sm font-medium text-(--pink-ink)">
                {actionError() ?? ""}
              </Text>
            </View>
          </If>

          <If when={viewer() === null}>
            <View class="gap-2">
              <If when={publicCanJoin()}>
                <Text class="text-sm text-muted-foreground">{ACTION_COPY.anonymousHint}</Text>
                <View
                  testID="login-to-join"
                  role="button"
                  onPress={() => {
                    const id = current()?.id;
                    if (id) {
                      props.navigate({
                        name: "login",
                        next: `/activities/${encodeURIComponent(id)}`,
                        mode: "sign-in",
                      });
                    }
                  }}
                  class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
                >
                  <Text class="text-base font-bold text-primary-foreground">
                    {props.narrowGuest() ? "登录后加入" : "加入活动"}
                  </Text>
                </View>
              </If>
              <If when={!publicCanJoin()}>
                <Text testID="activity-state" class="text-base text-muted-foreground">
                  {stateCopy() ?? "当前无法加入"}
                </Text>
                <View
                  testID="see-other-activities"
                  role="button"
                  onPress={() =>
                    props.navigate({
                      name: "discover",
                      cityId: props.currentCityId(),
                      type: null,
                      tagIds: [],
                    })
                  }
                  class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
                >
                  <Text class="text-sm font-semibold text-(--ink-2)">看看其他活动</Text>
                </View>
              </If>
            </View>
          </If>

          <If when={viewer() !== null && viewer()?.joined !== true}>
            <View class="gap-2">
              <If when={viewer()?.can_join === true}>
                <Text class="text-sm text-muted-foreground">
                  {actionCopy(ACTION_COPY.signInReturnHint, {
                    spots: current()?.spots_left ?? 0,
                  })}
                </Text>
                <View
                  testID="join"
                  role="button"
                  accessibilityState={{ disabled: busy() }}
                  onPress={() => {
                    if (!busy()) props.onJoin();
                  }}
                  class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
                >
                  <Text class="text-base font-bold text-primary-foreground">
                    {busy() && pendingKind() === "join" ? "加入中…" : "加入活动"}
                  </Text>
                </View>
                <Text class="text-xs text-muted-foreground">{ACTION_COPY.joinNote}</Text>
              </If>
              <If when={viewer()?.can_join !== true}>
                <Text testID="cannot-join" class="text-base text-muted-foreground">
                  {cannotJoinText()}
                </Text>
                <If when={stateCopy() !== null && lifecycle() !== "pending_confirmation"}>
                  <Text testID="activity-state" class="text-sm text-muted-foreground">
                    {stateCopy() ?? ""}
                  </Text>
                </If>
                <If
                  when={
                    lifecycle() === "pending_confirmation" ||
                    lifecycle() === "confirmed" ||
                    lifecycle() === "cancelled" ||
                    lifecycle() === "ended" ||
                    lifecycle() === "unformed" ||
                    lifecycle() === "in_progress"
                  }
                >
                  <View
                    testID="see-other-activities"
                    role="button"
                    onPress={() =>
                      props.navigate({
                        name: "discover",
                        cityId: props.currentCityId(),
                        type: null,
                        tagIds: [],
                      })
                    }
                    class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
                  >
                    <Text class="text-sm font-semibold text-(--ink-2)">看看其他活动</Text>
                  </View>
                </If>
              </If>
            </View>
          </If>

          <If when={viewer()?.can_ask_host === true && viewer()?.joined !== true}>
            <View
              testID="ask-host"
              role="button"
              onPress={() => {
                const id = current()?.id;
                if (id) props.navigate({ name: "ask_host", activityId: id });
              }}
              class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
            >
              <Text class="text-base font-semibold text-(--ink-2)">问发起人</Text>
            </View>
          </If>

          <If
            when={
              viewer() !== null &&
              viewer()?.joined === true &&
              viewer()?.role !== "host" &&
              current() !== null
            }
          >
            <View class="gap-3 border-t border-(--line-2) pt-4">
              <View class="gap-1">
                <Text testID="joined-status" class="text-base font-bold text-foreground">
                  {joinedText()}
                </Text>
                <Text class="text-sm text-muted-foreground">
                  {lifecycle() === "pending_confirmation"
                    ? ACTION_COPY.memberNote
                    : lifecycleDescription(lifecycle())}
                </Text>
              </View>
              <If when={viewer()?.can_read_group === true && viewer()?.conversation_id !== null}>
                <View
                  testID="enter-group"
                  role="button"
                  onPress={() => {
                    const conversationId = viewer()?.conversation_id;
                    if (conversationId) {
                      props.navigate({ name: "conversation", id: conversationId });
                    }
                  }}
                  class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
                >
                  <Text class="text-base font-bold text-primary-foreground">
                    {ACTION_COPY.enterGroup}
                  </Text>
                </View>
              </If>
              <If when={viewer()?.can_leave === true}>
                <View
                  testID="leave"
                  role="button"
                  accessibilityState={{ disabled: busy() }}
                  onPress={() => props.onLeave()}
                  class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-destructive bg-card px-5 py-3 active:bg-(--pink)"
                >
                  <Text class="text-base font-semibold text-destructive">{ACTION_COPY.leave}</Text>
                </View>
              </If>
            </View>
          </If>

          <If when={viewer()?.role === "host"}>
            <View class="gap-3 border-t border-(--line-2) pt-4">
              <View class="gap-1">
                <View class="flex-row items-center justify-between gap-2">
                  <Text class="text-base font-bold text-foreground">
                    {ACTION_COPY.hostManageTitle}
                  </Text>
                  <Text
                    testID="joined-status"
                    class="rounded-(--radius-chip) bg-(--amber-soft) px-2.5 py-1 text-xs font-semibold text-(--amber-ink)"
                  >
                    {joinedText()}
                  </Text>
                </View>
                <Text class="text-xs text-muted-foreground">
                  {`${current()?.going_count ?? 0} / ${current()?.capacity ?? 0} 人 · 仅发起人可管理`}
                </Text>
              </View>
              <If when={viewer()?.can_confirm === true}>
                <View
                  testID="confirm"
                  role="button"
                  accessibilityState={{ disabled: busy() }}
                  onPress={() => props.onConfirmActivity()}
                  class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
                >
                  <Text class="text-base font-bold text-primary-foreground">
                    {busy() && pendingKind() === "confirm" ? "处理中…" : ACTION_COPY.confirm}
                  </Text>
                </View>
              </If>
              <If when={lifecycle() === "pending_confirmation" && viewer()?.can_confirm === true}>
                <Text class="text-xs text-muted-foreground">
                  确认成行后会立刻停止招募，大家也会收到通知。
                </Text>
              </If>
              <If when={stateCopy() !== null && viewer()?.can_confirm !== true}>
                <Text testID="activity-state" class="text-sm text-muted-foreground">
                  {stateCopy() ?? ""}
                </Text>
              </If>
              <View class="flex-row gap-2">
                <If when={viewer()?.can_edit === true}>
                  <View
                    testID="edit-activity"
                    role="button"
                    onPress={() => {
                      const id = current()?.id;
                      if (id) props.navigate({ name: "activity_edit", id });
                    }}
                    class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-3 active:bg-(--amber-soft)"
                  >
                    <Text class="text-base font-semibold text-(--ink-2)">
                      {ACTION_COPY.editActivity}
                    </Text>
                  </View>
                </If>
                <If when={viewer()?.can_cancel === true}>
                  <View
                    testID="cancel-activity"
                    role="button"
                    accessibilityState={{ disabled: busy() }}
                    onPress={() => props.onCancelActivity()}
                    class="min-h-11 flex-1 items-center justify-center rounded-(--radius-chip) border-[1.5px] border-destructive bg-card px-4 py-3 active:bg-(--pink)"
                  >
                    <Text class="text-base font-semibold text-destructive">
                      {busy() && pendingKind() === "cancel"
                        ? "处理中…"
                        : ACTION_COPY.cancelActivity}
                    </Text>
                  </View>
                </If>
              </View>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
