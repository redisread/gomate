import { Input } from "nsh/base";
import { Text, View } from "nsh";
import type { WebSession } from "../app/api";
import { activityListTime } from "../core/format";
import type { OutboxAskHostItem, OutboxItem, OutboxMessageItem } from "../local-store";
import {
  directChatTitle,
  errorMessage,
  groupAnnouncementLabel,
  PHASE2_COPY,
} from "../core/messages";
import { displayNickname } from "../profile/people";
import type { Route, RouteInput } from "../navigation/routes";
import type { ActivityDetail, Conversation } from "../core/types";
import { UserAvatar } from "../appearance/warm-ui";
import type { Accessor } from "./access";
import type { MessagingStore } from "../stores/messaging";

export interface MessagesScreenProps {
  navigation: {
    route: Accessor<Route>;
    narrow: Accessor<boolean>;
    navigate: (input: RouteInput) => void;
    goBack: (fallback: Route) => void;
  };
  identity: {
    session: Accessor<WebSession["user"] | null>;
    currentCityId: Accessor<string | null>;
    accountNickname: Accessor<string>;
    activityCache: Record<string, ActivityDetail>;
  };
  messaging: MessagingStore;
}

export function createMessagesViews(props: MessagesScreenProps) {
  const { navigation, identity, messaging } = props;
  const { route, narrow, navigate, goBack } = navigation;
  const { session, currentCityId, accountNickname, activityCache } = identity;
  const {
    unread,
    conversations,
    conversationsCursor,
    conversationsLoading,
    conversationsLoadingMore,
    conversationsError,
    conversation,
    conversationLoading,
    conversationError,
    conversationAccessLost,
    conversationLostKind,
    conversationLostActivityId,
    messages,
    messagesCursor,
    messagesLoading,
    messagesLoadingOlder,
    messagesError,
    directContextId,
    directContextActivity,
    composerText,
    sendBusy,
    sendError,
    failedSend,
    outboxItems,
    askActivity,
    askActivityLoading,
    askActivityError,
    askBody,
    askBusy,
    askError,
    loadConversations,
    loadConversation,
    loadOlderMessages,
    openAnnouncementEditor,
    unblockPeer,
    retryFailedSend,
    submitMessage,
    retryOutbox,
    discardOutbox,
    submitAskHost,
    directAwaitingReply,
    canCompose,
  } = messaging;

  function conversationTitle(conv: Conversation): string {
    if (conv.kind === "activity_group") {
      const title = conv.activity?.title ?? "活动群";
      return `${title} · 活动群`;
    }
    return directChatTitle(displayNickname(conv.peer?.nickname, "对方"));
  }

  function conversationPreview(conv: Conversation): string {
    const last = conv.last_message;
    if (!last) return "还没有消息";
    const preview = last.preview.trim();
    if (preview.length === 0) {
      if (last.kind === "activity_confirmed") return "系统 · 活动已确认成行";
      if (last.kind === "announcement_changed") return "系统 · 群公告已更新";
      if (last.kind === "announcement_withdrawn") return "系统 · 群公告已撤下";
      return "消息不可见";
    }
    return last.sender_nickname ? `${last.sender_nickname}：${preview}` : preview;
  }

  function messageSystemLabel(kind: string): string {
    if (kind === "activity_confirmed") return "系统　·　活动已确认成行";
    if (kind === "announcement_changed") return "系统　·　群公告已更新";
    if (kind === "announcement_withdrawn") return "系统　·　群公告已撤下";
    return "系统";
  }

  function messagesListContent() {
    const items = conversations();
    const noticeCount = unread().notices;
    const cur = route();
    return (
      <View testID="messages-page" class="gap-4">
        <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
          {PHASE2_COPY.messagesEyebrow}
        </Text>
        <View class="flex-row items-center justify-between gap-2">
          <Text
            testID="messages-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {PHASE2_COPY.messagesTitle}
          </Text>
        </View>

        <View
          testID="messages-notices-entry"
          role="button"
          onPress={() => navigate({ name: "notices" })}
          class="flex-row items-center gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
        >
          <View class="h-9 w-9 items-center justify-center rounded-full bg-muted">
            <Text class="text-base font-bold text-foreground">通</Text>
          </View>
          <View class="flex-1 gap-0">
            <Text class="text-base font-bold text-foreground">正式通知</Text>
            <Text class="text-sm text-muted-foreground">{PHASE2_COPY.noticesRowSubtitle}</Text>
          </View>
          <If when={noticeCount > 0}>
            <View
              testID="messages-notices-badge"
              class="min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5"
            >
              <Text class="text-xs font-semibold text-destructive-foreground">
                {String(noticeCount)}
              </Text>
            </View>
          </If>
        </View>

        <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.conversationsSection}</Text>

        <If when={conversationsLoading() && items.length === 0}>
          <Text testID="messages-loading" class="text-sm text-muted-foreground">
            {PHASE2_COPY.loading}
          </Text>
        </If>
        <If when={conversationsError() !== null && items.length === 0}>
          <Text testID="messages-error" class="text-sm text-destructive">
            {conversationsError() ?? ""}
          </Text>
          <View
            testID="messages-retry"
            role="button"
            onPress={() => {
              void loadConversations(true);
            }}
            class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.retry}</Text>
          </View>
        </If>
        <If when={!conversationsLoading() && conversationsError() === null && items.length === 0}>
          <View
            testID="messages-empty"
            class="gap-2 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          >
            <Text class="text-base font-bold text-foreground">
              {PHASE2_COPY.conversationsEmptyTitle}
            </Text>
            <Text class="text-sm text-muted-foreground">{PHASE2_COPY.conversationsEmptyBody}</Text>
          </View>
        </If>

        <View role="list" class="gap-2">
          <Each of={items} key={(entry) => entry.id}>
            {(entry) => {
              const item = entry();
              const selected = cur.name === "conversation" && cur.id === item.id;
              return (
                <View
                  testID={`conversation-${item.id}`}
                  role="button"
                  accessibilityState={{ selected }}
                  onPress={() => navigate({ name: "conversation", id: item.id })}
                  class={
                    selected
                      ? "flex-row items-center gap-3 rounded-(--radius-card) border border-(--amber-line) bg-(--amber-soft) p-4 shadow-card"
                      : item.unread_count > 0
                        ? "flex-row items-center gap-3 rounded-(--radius-card) border border-border border-l-2 border-l-(--amber-line) bg-card p-4 shadow-card"
                        : "flex-row items-center gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
                  }
                >
                  <If when={item.kind === "activity_group"}>
                    <View class="h-10 w-10 items-center justify-center rounded-full bg-muted">
                      <Text class="text-sm font-semibold text-foreground">群</Text>
                    </View>
                  </If>
                  <If when={item.kind === "direct"}>
                    <UserAvatar
                      userId={item.peer?.user_id}
                      avatarUrl={item.peer?.avatar_url}
                      name={displayNickname(item.peer?.nickname, "对方")}
                      initial={displayNickname(item.peer?.nickname, "对方").slice(0, 1)}
                      sizeClass="h-10 w-10"
                      textClass="text-sm font-semibold text-foreground"
                    />
                  </If>
                  <View class="flex-1 gap-0">
                    <Text class="text-base font-bold text-foreground">
                      {conversationTitle(item)}
                    </Text>
                    <Text class="text-sm text-muted-foreground">{conversationPreview(item)}</Text>
                  </View>
                  <If when={item.unread_count > 0}>
                    <View
                      testID={`conversation-unread-${item.id}`}
                      class="min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5"
                    >
                      <Text class="text-xs font-semibold text-destructive-foreground">
                        {String(item.unread_count)}
                      </Text>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>

        <If when={conversationsCursor() !== null}>
          <View
            testID="messages-load-more"
            role="button"
            accessibilityState={{ disabled: conversationsLoadingMore() }}
            onPress={() => {
              if (!conversationsLoadingMore()) void loadConversations(false);
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">
              {conversationsLoadingMore() ? PHASE2_COPY.loading : "加载更多"}
            </Text>
          </View>
        </If>
      </View>
    );
  }

  function messagesGuideContent() {
    return (
      <View
        testID="messages-guide"
        class="gap-2 rounded-(--radius-card) border border-border bg-card p-5 shadow-card"
      >
        <Text class="text-lg font-bold text-foreground">{PHASE2_COPY.messagesTitle}</Text>
        <Text class="text-sm text-muted-foreground">{PHASE2_COPY.conversationsSection}</Text>
      </View>
    );
  }

  function outboxBubbleList(items: OutboxItem[], prefix: string) {
    return (
      <If when={items.length > 0}>
        <View testID={`${prefix}-list`} class="gap-2">
          <Each of={items} key={(entry) => entry.op_key}>
            {(entry) => {
              const item = entry();
              const failed = item.state === "failed";
              return (
                <View testID={`${prefix}-item-${item.op_key}`} role="row" class="items-end gap-1">
                  <Text class="text-xs text-muted-foreground">{failed ? "我 · 未发送" : "我"}</Text>
                  <View
                    class={
                      failed
                        ? "max-w-[85%] gap-1 rounded-(--radius-field) border border-destructive bg-card px-4 py-2"
                        : "max-w-[85%] rounded-(--radius-field) bg-primary/70 px-4 py-2"
                    }
                  >
                    <Text
                      testID={`${prefix}-body-${item.op_key}`}
                      class={
                        failed
                          ? "text-base text-foreground"
                          : "text-base font-semibold text-primary-foreground"
                      }
                    >
                      {item.body}
                    </Text>
                    <Text
                      testID={`${prefix}-state-${item.op_key}`}
                      class={
                        failed
                          ? "text-xs font-semibold text-destructive"
                          : "text-xs text-primary-foreground"
                      }
                    >
                      {failed ? PHASE2_COPY.sendFailedTitle : PHASE2_COPY.sending}
                    </Text>
                    <If when={failed}>
                      <Text class="text-xs text-muted-foreground">
                        {PHASE2_COPY.sendFailedBody}
                      </Text>
                      <If when={item.error_code !== null}>
                        <Text class="text-xs text-muted-foreground">
                          {errorMessage(item.error_code ?? "")}
                        </Text>
                      </If>
                      <View class="mt-1 flex-row gap-2">
                        <View
                          testID={`${prefix}-retry-${item.op_key}`}
                          role="button"
                          onPress={() => {
                            void retryOutbox(item);
                          }}
                          class="min-h-9 items-center justify-center rounded-(--radius-chip) bg-primary px-3 py-1.5 active:bg-(--amber-deep)"
                        >
                          <Text class="text-sm font-bold text-primary-foreground">
                            {PHASE2_COPY.retrySend}
                          </Text>
                        </View>
                        <View
                          testID={`${prefix}-discard-${item.op_key}`}
                          role="button"
                          onPress={() => {
                            void discardOutbox(item);
                          }}
                          class="min-h-9 items-center justify-center rounded-(--radius-chip) border border-border bg-card px-3 py-1.5 active:bg-(--amber-soft)"
                        >
                          <Text class="text-sm font-semibold text-(--ink-2)">丢弃</Text>
                        </View>
                      </View>
                    </If>
                  </View>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
    );
  }

  function askHostContent() {
    const cur = route();
    const activity = askActivity();
    const host = displayNickname(activity?.host.nickname, "发起人");
    const title = directChatTitle(host);
    const queuedOutbox = outboxItems().filter(
      (item): item is OutboxAskHostItem =>
        item.kind === "ask_host" && cur.name === "ask_host" && item.activity_id === cur.activityId,
    );
    const goActivity = () => {
      if (cur.name === "ask_host") {
        goBack({ name: "activity", id: cur.activityId });
      }
    };
    return (
      <View testID="ask-host-page" class="gap-4">
        <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
          {PHASE2_COPY.directEyebrow}
        </Text>
        <Text
          testID="ask-host-title"
          role="header"
          accessibilityLevel={1}
          class="text-2xl font-extrabold tracking-tight text-foreground"
        >
          {title}
        </Text>
        <If when={askActivityLoading() && activity === null}>
          <Text testID="ask-host-loading" class="text-sm text-muted-foreground">
            {PHASE2_COPY.loading}
          </Text>
        </If>
        <If when={askActivityError() !== null && activity === null}>
          <Text testID="ask-host-load-error" class="text-sm text-destructive">
            {askActivityError() ?? ""}
          </Text>
          <View
            testID="ask-host-back-activity"
            role="button"
            onPress={goActivity}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.backToActivity}</Text>
          </View>
        </If>
        <If when={activity !== null}>
          <View
            testID="ask-host-context"
            role="button"
            onPress={goActivity}
            class="gap-1 rounded-(--radius-field) bg-muted p-3"
          >
            <Text class="text-xs text-muted-foreground">{PHASE2_COPY.fromActivity}</Text>
            <Text class="text-sm text-foreground">
              {`${activity?.title ?? ""}${activity ? `  ${activityListTime(activity.starts_at, activity.timezone)}` : ""}　·　${PHASE2_COPY.viewActivityPlan}`}
            </Text>
          </View>
          <View class="gap-1">
            <Text class="text-base font-bold text-foreground">{PHASE2_COPY.firstMessageTitle}</Text>
            <Text class="text-sm text-muted-foreground">{PHASE2_COPY.firstMessagePrompt}</Text>
          </View>
          <Input
            testID="ask-host-body"
            value={askBody()}
            onChange={(e) => {
              askBody.set(e.value);
              askError.set(null);
            }}
            placeholder={PHASE2_COPY.messageInputPlaceholder}
            multiline={true}
            class="min-h-24 w-full rounded-(--radius-field) border border-(--input) bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
          />
          <Text class="text-xs text-muted-foreground">{PHASE2_COPY.firstMessageHint}</Text>
          <If when={askError() !== null}>
            <Text testID="ask-host-error" class="text-sm text-destructive">
              {askError() ?? ""}
            </Text>
          </If>
          {outboxBubbleList(queuedOutbox, "ask-outbox")}
          <View
            testID="ask-first-submit"
            role="button"
            accessibilityState={{ disabled: askBusy() }}
            onPress={() => {
              void submitAskHost();
            }}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
          >
            <Text class="text-base font-bold text-primary-foreground">
              {askBusy() ? PHASE2_COPY.sending : PHASE2_COPY.askFirst}
            </Text>
          </View>
          <View
            testID="ask-host-back-activity"
            role="button"
            onPress={goActivity}
            class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
          >
            <Text class="text-base font-semibold text-(--ink-2)">{PHASE2_COPY.backToActivity}</Text>
          </View>
        </If>
      </View>
    );
  }

  function conversationContent() {
    const cur = route();
    const conv = conversation();
    const isGroup = conv?.kind === "activity_group";
    const cachedHost = conv?.activity_id
      ? activityCache[conv.activity_id]?.host.nickname
      : undefined;
    const hostName =
      conv?.membership?.role === "host" ? accountNickname() : displayNickname(cachedHost, "发起人");
    const items = messages();
    const me = session()?.id ?? null;
    const awaiting = conv !== null && directAwaitingReply(conv);
    const composerAllowed = canCompose(conv);
    const title = conv
      ? conv.kind === "activity_group"
        ? conversationTitle(conv)
        : directChatTitle(displayNickname(conv.peer?.nickname, "对方"))
      : "";
    const contextActivity = directContextActivity();
    const contextId = directContextId();
    const lostActivityId = conversationLostActivityId();
    const lostDirect = conversationLostKind() === "direct";
    const queuedOutbox = outboxItems().filter(
      (item): item is OutboxMessageItem =>
        item.kind === "message" && item.conversation_id === conv?.id,
    );
    return (
      <View testID="conversation-page" class="gap-4">
        <If when={conversationAccessLost()}>
          <View
            testID="group-access-lost"
            class="gap-3 rounded-(--radius-card) border border-border bg-card p-4 shadow-card"
          >
            <If when={lostDirect}>
              <Text
                testID="conversation-lost-title"
                role="header"
                accessibilityLevel={1}
                class="text-xl font-extrabold tracking-tight text-foreground"
              >
                会话不存在或无法查看
              </Text>
              <Text class="text-base text-muted-foreground">
                这个对话找不到了，或者对方已停用。
              </Text>
              <View
                testID="conversation-back"
                role="button"
                onPress={() => goBack({ name: "messages" })}
                class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-base font-bold text-primary-foreground">
                  {PHASE2_COPY.noticesBack}
                </Text>
              </View>
            </If>
            <If when={!lostDirect}>
              <Text class="text-sm text-muted-foreground">{PHASE2_COPY.groupAccessLostTitle}</Text>
              <Text
                testID="group-access-lost-title"
                role="header"
                accessibilityLevel={1}
                class="text-xl font-extrabold tracking-tight text-foreground"
              >
                {PHASE2_COPY.groupAccessLostBody}
              </Text>
              <Text class="text-base text-muted-foreground">
                {PHASE2_COPY.groupAccessLostDetail}
              </Text>
              <View
                testID="view-public-activity"
                role="button"
                onPress={() => {
                  if (lostActivityId) navigate({ name: "activity", id: lostActivityId });
                  else
                    navigate({
                      name: "discover",
                      cityId: currentCityId(),
                      type: null,
                      tagIds: [],
                    });
                }}
                class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-base font-bold text-primary-foreground">
                  {PHASE2_COPY.viewPublicActivity}
                </Text>
              </View>
              <View
                testID="conversation-back"
                role="button"
                onPress={() => goBack({ name: "messages" })}
                class="min-h-11 w-full items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)"
              >
                <Text class="text-base font-semibold text-(--ink-2)">
                  {PHASE2_COPY.noticesBack}
                </Text>
              </View>
            </If>
          </View>
        </If>

        <If when={!conversationAccessLost() && conversationLoading()}>
          <Text testID="conversation-loading" class="text-base text-muted-foreground">
            {PHASE2_COPY.loading}
          </Text>
        </If>

        <If
          when={!conversationAccessLost() && !conversationLoading() && conversationError() !== null}
        >
          <Text testID="conversation-error" class="text-base text-destructive">
            {conversationError() ?? ""}
          </Text>
          <View
            testID="conversation-retry"
            role="button"
            onPress={() => {
              if (cur.name === "conversation") void loadConversation(cur.id);
            }}
            class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
          >
            <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.retry}</Text>
          </View>
        </If>

        <If
          when={
            !conversationAccessLost() &&
            !conversationLoading() &&
            conversationError() === null &&
            conv !== null
          }
        >
          <View class="flex-row items-center justify-between gap-2">
            <If when={narrow()}>
              <View
                testID="conversation-back"
                role="button"
                onPress={() => goBack({ name: "messages" })}
                class="min-h-11 justify-center px-1"
              >
                <Text class="text-sm text-muted-foreground">{PHASE2_COPY.noticesBack}</Text>
              </View>
            </If>
          </View>

          <Text class="text-xs font-semibold tracking-wide text-(--amber-ink)">
            {isGroup ? PHASE2_COPY.groupEyebrow : PHASE2_COPY.directEyebrow}
          </Text>
          <Text
            testID="conversation-title"
            role="header"
            accessibilityLevel={1}
            class="text-2xl font-extrabold tracking-tight text-foreground"
          >
            {title}
          </Text>

          <If when={isGroup !== true && contextId !== null}>
            <View
              testID="conversation-context"
              role="button"
              onPress={() => {
                if (contextId) navigate({ name: "activity", id: contextId });
              }}
              class="gap-1 rounded-(--radius-field) bg-muted p-3"
            >
              <Text class="text-xs text-muted-foreground">{PHASE2_COPY.fromActivity}</Text>
              <Text class="text-sm text-foreground">
                {`${contextActivity?.title ?? ""}${contextActivity ? `  ${activityListTime(contextActivity.starts_at, contextActivity.timezone)}` : ""}　·　${PHASE2_COPY.viewActivityPlan}`}
              </Text>
            </View>
          </If>

          <If when={isGroup && conv?.announcement !== null && conv?.announcement !== undefined}>
            <View
              testID="announcement-bar"
              class="gap-2 rounded-(--radius-field) border border-(--amber-border) bg-(--amber-soft) p-3"
            >
              <Text class="text-xs font-semibold text-(--amber-ink)">
                {groupAnnouncementLabel(hostName)}
              </Text>
              <Text testID="announcement-body" class="text-base text-foreground">
                {conv?.announcement?.body ?? ""}
              </Text>
              <If when={conv?.can_change_announcement === true}>
                <View
                  testID="edit-announcement"
                  role="button"
                  onPress={openAnnouncementEditor}
                  class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3 py-2 active:bg-(--amber-soft)"
                >
                  <Text class="text-sm font-semibold text-(--ink-2)">编辑公告</Text>
                </View>
              </If>
            </View>
          </If>

          <If
            when={
              isGroup &&
              conv?.can_change_announcement === true &&
              (conv?.announcement === null || conv?.announcement === undefined)
            }
          >
            <View
              testID="set-announcement"
              role="button"
              onPress={openAnnouncementEditor}
              class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">
                {PHASE2_COPY.announcementEditorTitle}
              </Text>
            </View>
          </If>

          <If when={isGroup && conv?.read_only === true}>
            <Text testID="read-only-banner" class="text-sm text-muted-foreground">
              {PHASE2_COPY.groupReadOnlyBanner}
            </Text>
          </If>

          <If when={messagesLoading() && items.length === 0}>
            <Text testID="messages-loading" class="text-sm text-muted-foreground">
              {PHASE2_COPY.loading}
            </Text>
          </If>
          <If when={messagesError() !== null}>
            <Text testID="messages-error" class="text-sm text-destructive">
              {messagesError() ?? ""}
            </Text>
          </If>
          <If when={messagesCursor() !== null && !messagesLoading()}>
            <View
              testID="load-older-messages"
              role="button"
              accessibilityState={{ disabled: messagesLoadingOlder() }}
              onPress={() => {
                void loadOlderMessages();
              }}
              class="min-h-11 self-center items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-4 py-2 active:bg-(--amber-soft)"
            >
              <Text class="text-sm font-semibold text-(--ink-2)">
                {messagesLoadingOlder() ? PHASE2_COPY.loading : PHASE2_COPY.loadMoreOlder}
              </Text>
            </View>
          </If>
          <If when={!messagesLoading() && messagesError() === null && items.length === 0}>
            <Text testID="conversation-empty" class="text-sm text-muted-foreground">
              还没有消息
            </Text>
          </If>

          <View testID="messages-list" role="list" class="gap-2">
            <Each of={items} key={(entry) => entry.id}>
              {(entry) => {
                const item = entry();
                const system =
                  item.kind === "announcement_changed" ||
                  item.kind === "announcement_withdrawn" ||
                  item.kind === "activity_confirmed";
                const mine = item.sender !== null && item.sender?.user_id === me;
                return system ? (
                  <View testID={`message-${item.id}`} role="row" class="items-center">
                    <Text class="text-xs text-muted-foreground">
                      {messageSystemLabel(item.kind)}
                    </Text>
                  </View>
                ) : (
                  <View
                    testID={`message-${item.id}`}
                    role="row"
                    class={mine ? "items-end gap-1" : "items-start gap-1"}
                  >
                    <Text class="text-xs text-muted-foreground">
                      {mine
                        ? item.kind === "dm_request"
                          ? "我 · 已发送"
                          : "我"
                        : displayNickname(item.sender?.nickname, isGroup ? "同行者" : "对方")}
                    </Text>
                    <View
                      class={
                        mine
                          ? "max-w-[85%] rounded-(--radius-field) bg-primary px-4 py-2"
                          : "max-w-[85%] rounded-(--radius-field) bg-muted px-4 py-2"
                      }
                    >
                      <Text
                        testID={`message-body-${item.id}`}
                        class={
                          mine
                            ? "text-base font-semibold text-primary-foreground"
                            : "text-base text-foreground"
                        }
                      >
                        {item.hidden || item.body === null ? "消息不可见" : item.body}
                      </Text>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
          {outboxBubbleList(queuedOutbox, "outbox")}

          <If when={conv?.kind === "direct" && conv?.blocked_by_me === true}>
            <View
              testID="blocked-by-me-banner"
              class="gap-2 rounded-(--radius-field) border border-border bg-muted p-3"
            >
              <Text class="text-sm text-foreground">{PHASE2_COPY.blockedByMeBanner}</Text>
              <Text class="text-xs text-muted-foreground">{PHASE2_COPY.blockedByMeHint}</Text>
              <View
                testID="unblock-peer"
                role="button"
                onPress={() => {
                  const peerId = conv?.peer?.user_id;
                  if (peerId) void unblockPeer(peerId);
                }}
                class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) border-[1.5px] border-border bg-card px-3 py-2 active:bg-(--amber-soft)"
              >
                <Text class="text-sm font-semibold text-(--ink-2)">{PHASE2_COPY.unblock}</Text>
              </View>
              <If when={sendError() !== null}>
                <Text testID="send-error" class="text-sm text-destructive">
                  {sendError() ?? ""}
                </Text>
              </If>
            </View>
          </If>

          <If
            when={
              conv?.kind === "direct" && conv?.blocked_by_me !== true && conv?.blocked_me === true
            }
          >
            <Text testID="blocked-me-banner" class="text-sm text-muted-foreground">
              {PHASE2_COPY.blockedMeBanner}
            </Text>
          </If>

          <If when={conv?.kind === "direct" && awaiting}>
            <Text testID="awaiting-reply" class="text-sm text-muted-foreground">
              {PHASE2_COPY.awaitingReply}
            </Text>
          </If>

          <If
            when={
              conv?.read_only !== true &&
              conv?.blocked_by_me !== true &&
              conv?.blocked_me !== true &&
              !awaiting &&
              composerAllowed
            }
          >
            <If when={failedSend() !== null}>
              <View
                testID="send-failed"
                class="gap-2 rounded-(--radius-field) border border-destructive bg-card p-3"
              >
                <Text class="text-sm font-semibold text-destructive">
                  {PHASE2_COPY.sendFailedTitle}
                </Text>
                <Text class="text-xs text-muted-foreground">{PHASE2_COPY.sendFailedBody}</Text>
                <If when={failedSend()?.message !== undefined}>
                  <Text class="text-xs text-muted-foreground">{failedSend()?.message ?? ""}</Text>
                </If>
                <View
                  testID="retry-send"
                  role="button"
                  accessibilityState={{ disabled: sendBusy() }}
                  onPress={retryFailedSend}
                  class="min-h-11 self-start items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
                >
                  <Text class="text-sm font-bold text-primary-foreground">
                    {PHASE2_COPY.retrySend}
                  </Text>
                </View>
              </View>
            </If>
            <If when={sendError() !== null && failedSend() === null}>
              <Text testID="send-error" class="text-sm text-destructive">
                {sendError() ?? ""}
              </Text>
            </If>
            <Text class="text-xs text-muted-foreground">没发出的草稿会自动帮你留在这里。</Text>
            <View class="flex-row items-end gap-2">
              <Input
                testID="message-input"
                value={composerText()}
                onChange={(e) => {
                  composerText.set(e.value);
                  if (sendError() !== null) sendError.set(null);
                }}
                placeholder={PHASE2_COPY.messageInputPlaceholder}
                multiline={true}
                class="min-h-11 flex-1 rounded-(--radius-field) border border-(--input) bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:border-(--ring) focus:ring-2 focus:ring-(--ring)"
              />
              <View
                testID="message-send"
                role="button"
                accessibilityState={{
                  disabled: sendBusy() || composerText().trim().length === 0,
                }}
                onPress={submitMessage}
                class="min-h-11 items-center justify-center rounded-(--radius-chip) bg-primary px-4 py-2 shadow-amber active:bg-(--amber-deep)"
              >
                <Text class="text-base font-bold text-primary-foreground">
                  {sendBusy() ? PHASE2_COPY.sending : PHASE2_COPY.send}
                </Text>
              </View>
            </View>
          </If>

          <If
            when={
              !composerAllowed &&
              conv?.read_only !== true &&
              conv?.blocked_by_me !== true &&
              conv?.blocked_me !== true &&
              !awaiting
            }
          >
            <Text class="text-sm text-muted-foreground">暂时无法发送消息。</Text>
          </If>
        </If>
      </View>
    );
  }

  return { messagesListContent, messagesGuideContent, askHostContent, conversationContent };
}

export function messagesListContent(props: MessagesScreenProps) {
  return createMessagesViews(props).messagesListContent();
}

export function messagesGuideContent(props: MessagesScreenProps) {
  return createMessagesViews(props).messagesGuideContent();
}

export function askHostContent(props: MessagesScreenProps) {
  return createMessagesViews(props).askHostContent();
}

export function conversationContent(props: MessagesScreenProps) {
  return createMessagesViews(props).conversationContent();
}
