/** UI copy mapped from stable English codes and lifecycle values (contract §7). */

const LIFECYCLE_LABELS: Record<string, string> = {
  pending_confirmation: "待确认",
  confirmed: "已成行",
  in_progress: "进行中",
  ended: "已结束",
  cancelled: "已取消",
  unformed: "未成行",
};

const LIFECYCLE_DESCRIPTIONS: Record<string, string> = {
  pending_confirmation: "等发起人确认成行",
  confirmed: "已确认出发，不再招新人",
  in_progress: "活动正在进行中",
  ended: "这场活动已经结束啦",
  unformed: "到点没确认，这场没能成行",
  cancelled: "发起人取消了这场活动",
};

export function lifecycleLabel(lifecycle: string): string {
  return LIFECYCLE_LABELS[lifecycle] ?? "活动";
}

export function lifecycleDescription(lifecycle: string): string {
  return LIFECYCLE_DESCRIPTIONS[lifecycle] ?? "";
}

export function spotsLabel(goingCount: number, capacity: number, spotsLeft: number): string {
  return `${goingCount}/${capacity} · 还空着 ${spotsLeft} 个位`;
}

/** Host credit on cards: "阿晴发起", or "发起人" when the host has no nickname. */
export function hostCredit(nickname: string | null | undefined): string {
  const name = (nickname ?? "").trim();
  return name.length > 0 ? `${name}发起` : "发起人";
}

export const ACTIVITY_TYPES: { value: string; label: string }[] = [
  { value: "travel", label: "旅行" },
  { value: "citywalk", label: "城市漫步" },
  { value: "hiking", label: "徒步" },
  { value: "food_and_drink", label: "美食" },
  { value: "other", label: "其他" },
];

export function activityTypeLabel(type: string): string {
  const found = ACTIVITY_TYPES.find((item) => item.value === type);
  return found?.label ?? "活动";
}

/** Status line on an activity card: open spots, full, or recruitment closed. */
export function activityCardStatus(activity: {
  going_count: number;
  capacity: number;
  spots_left: number;
  recruitment_open: boolean;
  lifecycle: string;
}): string {
  if (activity.lifecycle !== "pending_confirmation") {
    return `${lifecycleLabel(activity.lifecycle)} · ${activity.going_count}/${activity.capacity} 人`;
  }
  if (activity.spots_left <= 0) {
    return `已满员 · ${activity.going_count}/${activity.capacity} 人`;
  }
  if (!activity.recruitment_open) {
    return `招募已关闭 · ${activity.going_count}/${activity.capacity} 人`;
  }
  return spotsLabel(activity.going_count, activity.capacity, activity.spots_left);
}

/** Spots/recruitment line on a discover or place card (D01/D08). */
export function listSpotsText(activity: {
  spots_left: number;
  going_count: number;
  capacity: number;
  recruitment_open: boolean;
  lifecycle: string;
}): string {
  if (activity.lifecycle !== "pending_confirmation") return lifecycleLabel(activity.lifecycle);
  if (activity.spots_left <= 0) return "已满员";
  if (!activity.recruitment_open) return "招募已关闭";
  return `还空着 ${activity.spots_left} 个位`;
}

/** Why the signed-in viewer cannot join, following contract §3.1. */
export function cannotJoinReason(activity: {
  spots_left: number;
  recruitment_open: boolean;
  lifecycle: string;
  viewer: { left_reason: string | null } | null;
}): string {
  if (activity.viewer?.left_reason === "removed") return errorMessage("removed_cannot_rejoin");
  if (activity.spots_left <= 0) return "这场已满，未能加入";
  if (activity.lifecycle === "cancelled") return "活动已取消，不再接受报名";
  if (activity.lifecycle === "ended") return "活动已结束，不再接受报名";
  if (activity.lifecycle === "unformed") return "活动未成行，不再接受报名";
  if (activity.lifecycle === "in_progress") return "活动已开始，无法加入";
  if (!activity.recruitment_open) return errorMessage("recruitment_closed");
  return "当前无法加入";
}

/** Lifecycle status block on the activity detail page (A10–A15). */
export function activityStateCopy(lifecycle: string, spotsLeft: number): string | null {
  switch (lifecycle) {
    case "confirmed":
      return "这场已定好出发，不再招新人啦。";
    case "in_progress":
      return "这场已经出发啦，没法中途加入。";
    case "ended":
      return "这场已经结束了，留着当份行程纪念吧。";
    case "unformed":
      return "这场到点没能成行，去看看别的安排吧。";
    case "cancelled":
      return "发起人已取消这场活动，不用去集合啦。";
    default:
      return spotsLeft <= 0 ? "这场已满员，去看看别的场次吧。" : null;
  }
}

/** Dialog and action copy from the product boards (A03/A04/H06/H07/H08). */
export const ACTION_COPY = {
  back: "‹ 返回",
  joinHint: "还空着 {spots} 个位，来吗？",
  joinNote: "等发起人确认成行 · 参加人数包含发起人",
  anonymousHint: "发起人确认后才算正式成行；有疑问可以先私聊，不占名额。",
  memberPending: "已加入，等发起人确认成行",
  memberNote: "已占好位，等发起人确认成行；随时可以点下方进群打个招呼。",
  signInReturnHint: "回来啦，还空着 {spots} 个位——等你点一下才算报名。",
  leaveTitle: "确定要退出这场活动吗？",
  leaveBody: "退出后空位会留给其他想来的人，活动群也会随之关闭；和发起人的私聊不受影响。",
  leaveConfirm: "确定退出",
  leaveCancel: "先留着",
  confirmTitle: "确定就这么出发啦？",
  confirmBody:
    "确认后会立刻停止招募（就算后续有人退出也不会再开放），同时会给每位同行者发一条正式成行通知。",
  confirmAction: "确认成行并停止招募",
  confirmCancel: "再等等",
  cancelTitle: "确定取消这场活动吗？",
  cancelBody: "大家会第一时间收到取消通知。原报名记录会留作纪念；如果改期重发，需要大家重新报名。",
  cancelAction: "确定取消活动",
  cancelCancel: "保留活动",
  removeTitle: "要把 {nickname} 移出这场活动吗？",
  removeBody: "移出后会通知对方，对方将无法再看活动群，也不能自行重新加入。",
  removeAction: "移除成员",
  removeCancel: "保留成员",
  shareTitle: "叫上朋友一起去",
  shareBody: "分享的是公开活动页，放心，不会露出群聊和成员名单。",
  shareCopy: "复制活动链接",
  shareSystem: "系统分享",
  shareCancel: "取消",
  shareCopied: "活动链接已复制",
  shareCopyFailed: "复制失败，请手动复制链接",
  shareShared: "已打开系统分享",
  shareSystemFailed: "系统分享未成功，可以复制链接",
  cityTitle: "切换城市",
  citySubtitle: "只列出已开放的城市，发现与地点一起切换。",
  cityCurrent: "当前城市 ✓",
  cityNote: "目前先在深圳营业，更多城市正在路上。",
  cityApply: "切换过去",
  discoverEmptyTitle: "这次没撞上合适的",
  discoverEmptyBody: "换个玩法或标签再试试？",
  discoverClearFilters: "清除筛选",
  discoverLoadMore: "继续往下滑，加载全部活动",
  discoverEnd: "翻到底啦，近期活动都在这儿了",
  discoverGuideTitle: "在左侧选一场活动",
  discoverGuideBody: "查看时间、主地点和还空着几个位，再决定要不要加入。",
  placesGuideTitle: "在左侧选一个地点",
  placesGuideBody: "看看地点介绍和这里的活动。",
  placeActivitiesEmptyTitle: "暂无可加入的活动",
  placeActivitiesEmptyBody: "想找人同行，可以看看全城的其他活动。",
  placeActivitiesEmptyBodyWide: "想找人同行，可以看看深圳的其他活动。",
  placeSeeOtherPlaces: "看深圳其他地点",
  placeSeeAll: "看全城活动",
  placeSeeAllWide: "看深圳全部活动",
  messagesEmptyTitle: "还没有消息",
  messagesEmptyBody: "活动群聊和正式通知会出现在这里。",
  loginReturnSubtitle: "登录不会自动替你报名，回来后想不想去你说了算。",
  loginContinue: "继续登录",
  loginCancelBack: "取消，回公开详情",
  loginBack: "返回",
  loginPlainSubtitle: "输入邮箱和密码，继续你的周末计划。",
  notFoundTitle: "这场活动找不到了",
  notFoundBody: "可能链接有误，或者活动已经下线。回发现页逛逛近期大家在去哪吧。",
  notFoundAction: "返回发现页",
  loadFailed: "加载失败",
  retry: "重试",
  loading: "加载中…",
  notJoinedYet: "已经登录好了，等你点一下才算报名。",
  membersTitle: "这次同行的人",
  hostManageTitle: "活动管理",
  hostRole: "发起人",
  memberRole: "成员",
  remove: "移除",
  leave: "退出活动",
  enterGroup: "进入活动群",
  confirm: "确认成行",
  cancelActivity: "取消活动",
  editActivity: "编辑活动",
} as const;

/** Publish flow (H01/H02/H09/H10/H11/H12/H14). */
export const PUBLISH_COPY = {
  formEyebrow: "攒个局 · 填写安排",
  formTitle: "发起活动",
  reviewEyebrow: "发布前 · 最后看一眼",
  reviewTitle: "核对安排",
  successEyebrow: "发布成功",
  successTitle: "活动已经发出去啦",
  successBody: "你是第一位成员，活动群也建好了。等人齐了记得回来确认成行哦。",
  titleLabel: "活动标题 *",
  titlePlaceholder: "南头古城巷弄散步",
  locationLabel: "主地点 *",
  locationPlaceholder: "选择主地点",
  locationDialogTitle: "选择主地点",
  locationDialogBody: "选最核心的那一处就好，其他地点或集合细节写在活动说明里。",
  locationApply: "就选这里",
  locationEmpty: "当前城市还没有可选的主地点",
  scheduleLabel: "活动时间 *",
  startDatePlaceholder: "开始日期 2026-12-12",
  startTimePlaceholder: "开始 16:30",
  endDatePlaceholder: "结束日期 2026-12-12",
  endTimePlaceholder: "结束 18:00",
  capacityLabel: "计划人数（含你自己） *",
  capacityPlaceholder: "5 人",
  typeLabel: "主要玩法 * / 可选标签",
  typeSingle: "主要玩法 · 单选",
  tagsMulti: "公共标签 · 可多选",
  tagsEmpty: "暂无标签",
  multiStopLabel: "多站路线",
  multiStopHint: "会在多个地点停靠，途经地点可以写在活动说明里。",
  descriptionLabel: "活动说明",
  descriptionPlaceholder: "说说集合点、大概安排、费用或注意事项，让伙伴心里有底。",
  noDescription: "未填写活动说明",
  reviewNote: "地点和玩法都选好了 · 总人数里已经算上你。",
  reviewPublishNote: "发布后大家就能看到这场活动，也会自动建好活动群。",
  unpublished: "尚未发布",
  next: "下一步：核对安排",
  back: "返回修改",
  submit: "确认并发布",
  submitting: "发布中…",
  cancel: "取消",
  manage: "管理这场活动",
  viewPublic: "查看公开详情",
  loginTitle: "发起活动",
  loginPrompt: "登录后，就能发起自己的活动啦。",
  failedTitle: "这次没发出去",
  scheduleHint: "结束须晚于开始，且开始时间需晚于现在。",
  networkTitle: "网络异常",
  networkHint: "请检查网络后重试。",
} as const;

/** My trips (J01/J02/J03/J04). */
export const TRIPS_COPY = {
  eyebrowUpcoming: "行程 · 即将出发",
  eyebrowPast: "行程 · 走过的路",
  title: "我的行程",
  tabUpcoming: "接下来",
  tabPast: "历史行程",
  roleAll: "全部",
  roleFilterJoined: "已加入",
  roleFilterHosted: "我发起的",
  newActivity: "＋ 发起活动",
  loading: "加载中…",
  loadingMore: "加载中…",
  loadMore: "加载更多行程",
  end: "你的行程都在这儿啦",
  retry: "重试",
  emptyTitle: "日历还是空的",
  emptyBody: "加入或自己发起一场活动，你的周末安排就会躺在这里。",
  emptyPastTitle: "还没有走过的记录",
  emptyPastBody: "一起去过的活动都会留在这里，以后翻翻也挺有意思。",
  emptyDiscover: "去看看活动",
  emptyPublish: "发起活动",
  viewDetail: "查看活动安排 →",
  roleHostPending: "我发起的 · 待确认成行",
  roleHostPrefix: "我发起的 · ",
  statusJoined: "已加入",
  statusJoinedPrefix: "已加入 · ",
  formerMember: "已退出这场活动",
} as const;

/** Edit activity (H04/H05/H12). */
export const EDIT_COPY = {
  eyebrow: "修改安排",
  title: "编辑活动安排",
  reviewEyebrow: "核对改动 · 还没保存",
  reviewTitle: "核对这次修改",
  next: "核对修改",
  save: "保存修改",
  saving: "保存中…",
  back: "返回修改",
  discard: "放弃修改",
  cancel: "取消",
  lockedLocationLabel: "主地点（已有伙伴报名，不可修改）",
  lockedScheduleLabel: "起止时间（已有伙伴报名，不可修改）",
  changedPrefix: "将修改：",
  unchangedNote: "其他没改的地方都会原样保留。",
  originalDescription: "原活动说明",
  newDescription: "新活动说明",
  noChanges: "还没改动任何内容",
  noChangesHint: "改点什么再来核对吧。",
  planChangedTitle: "活动信息刚刚有变化",
  planChangedHint: "已经帮你拉了最新版，看一眼再保存吧。",
  lockedTitle: "未能保存修改",
  lockedHint: "已有报名记录，主地点和时间已锁定。",
  reload: "重新核对",
  capacityTitle: (going: number) => `容量不能少于 ${going} 人`,
  capacityHint: (going: number) => `当前已有 ${going} 人参加，含发起人。请调整容量后再保存。`,
  networkTitle: "网络异常",
  networkHint: "请检查网络后重试。",
  notHost: "只有发起人可以编辑活动。",
  notEditable: "这场活动现在不能再改啦。",
  confirmedLocked: "已经确认成行啦，安排锁定不能再改，有补充可以直接在群里说。",
  terminalLocked: "活动已经结束或取消，不能再编辑啦。",
  notFound: "活动不存在或已不可见",
  backToActivity: "返回活动详情",
  loginTitle: "编辑活动",
  loginPrompt: "登录后编辑活动。",
  updated: "活动已更新",
  loading: "加载中…",
} as const;

/** Me / profile page (S06/S07), editing and account card (docs/design-profile.md). */
export const ME_COPY = {
  editEntry: "编辑资料",
  editPageTitle: "编辑资料",
  nicknameLabel: "昵称",
  nicknamePlaceholder: "1–30 字",
  nicknameCount: (count: number) => `${count}/30`,
  bioLabel: "简介",
  bioPlaceholder: "比如：周末爱逛老城区，喜欢拍照和速写",
  bioCount: (count: number) => `${count}/200`,
  bioEmptyHint: "写一句简介，让同行的人更快认识你",
  formNote: "大家会在活动和群里看到你的昵称，简介则展示在你的主页。",
  cancel: "取消",
  close: "关闭",
  save: "保存",
  saving: "保存中…",
  saved: "资料已保存",
  discardTitle: "放弃修改？",
  discardBody: "你修改的昵称或简介还没有保存。",
  discardAvatarBody: "你更换的头像还没有保存。",
  discardAvatarAndTextBody: "你修改的昵称、简介和头像还没有保存。",
  discardConfirm: "放弃修改",
  discardCancel: "继续编辑",
  avatarLabel: "头像",
  avatarChange: "更换头像",
  avatarPicking: "处理中…",
  avatarReset: "恢复默认头像",
  avatarRandom: "随机生成头像",
  avatarReroll: "换一个",
  avatarHint: "支持 JPG、PNG、WebP，最大 2MB",
  avatarUnsupported: "暂不支持 GIF 等格式，请选择 JPG、PNG 或 WebP 格式的图片",
  avatarDecodeFailed: "无法读取这张图片，请选择 JPG、PNG 或 WebP 格式的图片",
  avatarTooLarge: "图片处理后仍超过 2MB，请换一张更小的图片",
  avatarPickFailed: "无法打开相册，请检查相册权限后重试",
  accountSectionTitle: "账号设置",
  accountSectionHint: "保持资料真实、可联系",
  emailLabel: "邮箱",
  unverified: "未验证",
  verified: "已验证",
  unverifiedNote: "验证一下邮箱，活动成行或取消的通知才能第一时间发给你。",
  sendVerification: "发送验证邮件",
  resendVerification: "重新发送验证邮件",
  verificationSending: "发送中…",
  verificationSent: "验证邮件已寄出，去收件箱看看吧（没找到的话翻翻垃圾箱）。",
  verificationCooldown: (seconds: number) => `${seconds} 秒后可重新发送`,
  verificationRateLimited: "发送太频繁，请稍后再试",
  verificationFailed: "没发出去，请检查网络后重试",
  cityLabel: "当前城市",
  cityHint: "活动与地点推荐所在城市",
  settingsLabel: "设置",
  settingsHint: "外观与节日装饰",
  aboutLabel: "关于 GoMate",
  aboutHint: "版本与产品说明",
  signOut: "退出登录",
  signOutHint: "退出后仍会保留所选城市",
  signOutTitle: "退出当前账号？",
  signOutBody: "退出后需要重新登录才能看行程和消息；你选的城市我们会替你记着。",
  signOutConfirm: "退出登录",
  signOutCancel: "继续使用",
  signOutFailed: "退出登录失败，请稍后重试",
  loading: "加载中…",
  retry: "重试",
} as const;

export function actionCopy(template: string, values: Record<string, string | number>): string {
  let text = template;
  for (const [key, value] of Object.entries(values)) {
    text = text.split(`{${key}}`).join(String(value));
  }
  return text;
}

const ERROR_MESSAGES: Record<string, string> = {
  validation_failed: "有几项内容不太对劲，检查一下再提交吧",
  unauthenticated: "请先登录",
  account_inactive: "这个账号目前已停用，暂时没法操作",
  forbidden: "你暂时没有权限这么操作",
  origin_not_allowed: "页面状态有点过期，刷新一下再试试吧",
  not_found: "活动不存在或已不可见",
  payload_too_large: "图片不能超过 2MB",
  rate_limited: "点得太快啦，歇几秒再试试",
  internal_error: "服务器刚刚开了个小差，稍后再试试吧",
  invalid_credentials: "邮箱或密码不太对，再核对一下？",
  email_taken: "这个邮箱已经注册过啦，直接登录就行",
  invalid_token_response: "登录未完成，请稍后重试",
  keychain_write_failed: "无法安全保存登录信息，请稍后重试",
  city_not_open: "这座城市还在筹备中，敬请期待",
  request_key_conflict: "刚刚的操作撞车了，再试一次就好",
  location_not_available: "活动地点当前不可用",
  invalid_schedule: "活动时间设置不正确",
  unknown_tag: "所选标签不存在",
  plan_changed: "活动信息刚刚有变化，已刷新最新信息，请确认后再加入",
  activity_full: "这场已满，未能加入",
  recruitment_closed: "招募已关闭，无法加入",
  activity_started: "活动已开始，无法加入",
  activity_cancelled: "活动已取消",
  activity_terminal: "这场活动已经结束或取消，不能再操作啦",
  activity_locked: "活动安排已经锁定，现在没法修改啦",
  capacity_below_going: "总名额不能小于当前参加人数",
  host_cannot_join: "你是发起人，无需加入",
  removed_cannot_rejoin: "你已被移除，无法再次加入",
  member_not_active: "对方已经不在这场活动里了",
  activity_not_leaveable: "活动进行中，无法退出",
  dm_request_required: "请先通过「问发起人」发送第一条消息",
  group_read_only: "活动群已只读，无法发送消息",
  blocked: "无法向对方发送消息",
  awaiting_reply: "对方还未回复，请稍候",
  cannot_ask_self: "不能向自己提问",
  op_key_conflict: "这条消息和刚才的重复了，刷新看看是不是已经发出去",
  stale_membership: "你在这场活动里的状态刚刚变了，刷新一下页面吧",
  message_not_readable: "这条消息找不到了，或暂时看不了",
  not_notice_recipient: "通知不存在",
  invalid_redirect_uri: "无法继续",
  invalid_client: "无法继续",
};

export function errorMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? "刚刚没操作成功，稍后再试一次吧";
}

export function isNetworkFailure(error: unknown): boolean {
  // ApiError carries a numeric status; anything else thrown by fetch is a transport failure.
  return !(typeof error === "object" && error !== null && "status" in error);
}

/** Phase 2 messaging and formal notices copy (product-ui 06/07, contract §4–§5). */
export const PHASE2_COPY = {
  messagesTitle: "我的消息",
  messagesEyebrow: "消息 · 同行聊聊",
  noticesTitle: "我的通知",
  noticesEyebrow: "重要通知 · 仅自己可见",
  noticesRowSubtitle: "活动成行、取消与发起人提醒",
  conversationsSection: "私聊与活动群",
  conversationsEmptyTitle: "信箱还空着呢",
  conversationsEmptyBody: "加入一场活动，或者去向发起人打个招呼，聊天就会出现在这里。",
  noticesEmptyTitle: "暂时没有新通知",
  noticesEmptyBody: "活动成行、取消，或者需要你确认出发时，我们会第一时间在这里喊你。",
  noticesAll: "全部通知",
  noticesUnread: "未读",
  noticesReadAll: "全部标为已读",
  noticesMarkRead: "标为已读",
  noticesBack: "‹ 消息",
  groupEyebrow: "活动同行者　/　活动群",
  directEyebrow: "一对一私聊 · 不占报名名额",
  directTitle: "与{nickname}的私聊",
  groupAnnouncementLabel: "当前群公告　/　{host}",
  announcementEditorTitle: "当前群公告",
  announcementEditorEyebrow: "发起人　/　仅保留一条",
  announcementFieldLabel: "公告正文",
  announcementPlaceholder: "写一条公告…",
  announcementHint: "写点集合位置、认人暗号或临时提醒很合适；正式的时间地点还是以活动页为准。",
  announcementUpdate: "更新公告",
  announcementWithdraw: "撤下公告",
  announcementWithdrawTitle: "撤下当前公告？",
  announcementWithdrawBody: "撤下后群顶不再显示这条公告，活动本身的时间地点不会受影响。",
  announcementWithdrawConfirm: "撤下公告",
  announcementWithdrawCancel: "保留公告",
  announcementEmptyError: "公告内容不能为空，最多 500 字。",
  messageInputPlaceholder: "说点什么…",
  send: "发送",
  sending: "发送中…",
  retrySend: "重试本条",
  sendFailedTitle: "这条消息没发出去",
  sendFailedBody: "字还替你留着，点一下就能重发。",
  awaitingReply: "招呼已经打过去了，等对方回复后就能畅聊啦。",
  awaitingReplySendHint: "已经发过打招呼消息，等对方回复后再继续聊。",
  firstMessageTitle: "向发起人打个招呼",
  firstMessagePrompt: "想先问点什么？",
  firstMessageHint: "对方回复前可以先发一条消息，把想确认的事一次问清楚。",
  askFirst: "发送消息",
  askFirstFailed: "暂时没发出去",
  askFirstFailedBody: "稍后再试一下吧，刚刚没有重复发出。",
  backToActivity: "回活动页",
  returnToActivity: "返回活动",
  viewActivityPlan: "查看活动安排 →",
  fromActivity: "来自活动",
  groupReadOnlyBanner: "这场活动已经结束啦，群聊改为只读，聊天记录还留着供回味。",
  groupAccessLostTitle: "已离开这个活动群",
  groupAccessLostBody: "你现在不在这个群里了",
  groupAccessLostDetail: "退出或被移出活动后，无法再查看群聊和公告；原来的私聊不受影响。",
  viewPublicActivity: "查看公开活动",
  blockedByMeBanner: "你已屏蔽对方，无法发送消息。",
  blockedByMeHint: "解除屏蔽后可继续私聊。",
  blockedMeBanner: "对方已屏蔽你，无法发送消息。",
  unblock: "解除屏蔽",
  loadMoreOlder: "加载更早消息",
  loading: "加载中…",
  retry: "重试",
  noticeConfirmedSubtitle: "查看活动安排",
  noticeCancelledSubtitle: "查看记录",
  noticeReminderSubtitle: "仅发起人",
  noticeUnformedSubtitle: "查看记录",
  noticeRemovedSubtitle: "无法查看活动群",
  noticeOpenActivity: "打开活动页",
  noticeBack: "返回通知",
  noticeReadFailure: "通知无法打开，可能已不存在。",
  noticeConfirmedTitle: "好消息，这场确认成行啦",
  noticeCancelledTitle: "这场活动取消了",
  noticeUnformedTitle: "这场没能成行",
  noticeReminderTitle: "快出发啦，别忘确认成行",
  noticeRemovedTitle: "你已被移出这场活动",
  noticeConfirmedLead: "发起人已经拍板，「{title}」正式成行！",
  noticeConfirmedDetail: "队伍已经收口。出发前记得再看一眼集合时间和地点，别走岔啦。",
  noticeCancelledLead: "发起人已取消「{title}」。",
  noticeCancelledDetail: "不用赶去集合啦，把时间留给下一场好玩的事吧。",
  noticeUnformedLead: "「{title}」到了出发时间还没确认成行。",
  noticeUnformedDetail: "这场就不出发了，下次再约。",
  noticeReminderLead: "你发起的「{title}」还在等大家一句话：成不成行？",
  noticeReminderDetail: "如果到了开始时间还没确认，系统会自动记为未成行哦。",
  noticeRemovedLead: "「{title}」",
  noticeRemovedDetail: "已无法再查看活动群，和发起人的私聊不受影响。",
  noticeReadAction: "标为已读",
  noticeReadAllDone: "已全部标为已读",
  verifyTitle: "验证邮箱",
  verifyPending: "正在验证邮箱…",
  verifySuccessTitle: "邮箱已验证",
  verifySuccessBody: "邮箱验证好啦，以后活动成行或变动都不会漏掉通知。",
  verifyExpiredTitle: "验证链接已过期",
  verifyExpiredBody: "这条链接已经超时啦，回「我的」页面重新发一封就好。",
  verifyInvalidTitle: "验证链接无效",
  verifyInvalidBody: "这条验证链接好像失效了，麻烦重新发一封试试。",
  verifyMissingTitle: "验证链接不完整",
  verifyMissingBody: "请直接点击邮件里的链接打开这一页。",
  verifyBackLogin: "去登录",
  resetTitle: "重置密码",
  resetSubtitle: "请设置一个新的密码。",
  resetPasswordLabel: "新密码",
  resetPasswordPlaceholder: "至少 8 位",
  resetConfirmLabel: "确认新密码",
  resetConfirmPlaceholder: "再次输入新密码",
  resetSubmit: "重置密码",
  resetSubmitting: "提交中…",
  resetSuccessTitle: "密码已重置",
  resetSuccessBody: "新密码生效啦，回登录页用它登录吧。",
  resetExpiredTitle: "重置链接已过期",
  resetExpiredBody: "请回到登录页重新获取重置邮件。",
  resetInvalidTitle: "重置链接无效",
  resetInvalidBody: "这条重置链接已经失效，回登录页重新发一封吧。",
  resetMissingTitle: "重置链接不完整",
  resetMissingBody: "请直接点击邮件里的链接打开这一页。",
  resetMismatch: "两次输入的密码不一致",
  resetTooShort: "密码至少需要 8 位",
  resetBackLogin: "返回登录",
  resetRequestAgain: "重新获取",
} as const;

export function groupAnnouncementLabel(host: string): string {
  return `当前群公告　/　${host}`;
}

export function directChatTitle(nickname: string): string {
  return `与${nickname}的私聊`;
}

export type NoticeCopyKind =
  "confirmed" | "cancelled" | "unformed" | "host_confirm_reminder" | "member_removed";

export function noticeRowTitle(kind: string): string {
  switch (kind) {
    case "confirmed":
      return "活动已确认成行";
    case "cancelled":
      return "活动已取消";
    case "unformed":
      return "活动未成行";
    case "host_confirm_reminder":
      return "提醒：确认是否成行";
    case "member_removed":
      return "你已被移出这场活动";
    default:
      return "正式通知";
  }
}

export function noticeRowSubtitle(kind: string): string {
  switch (kind) {
    case "confirmed":
      return PHASE2_COPY.noticeConfirmedSubtitle;
    case "host_confirm_reminder":
      return PHASE2_COPY.noticeReminderSubtitle;
    case "member_removed":
      return PHASE2_COPY.noticeRemovedSubtitle;
    default:
      return PHASE2_COPY.noticeCancelledSubtitle;
  }
}

export function noticeKindBadge(kind: string): string {
  switch (kind) {
    case "confirmed":
      return "成";
    case "cancelled":
      return "消";
    case "unformed":
      return "未";
    case "host_confirm_reminder":
      return "提";
    case "member_removed":
      return "移";
    default:
      return "通";
  }
}

export function noticeDetailTitle(kind: string): string {
  switch (kind) {
    case "confirmed":
      return PHASE2_COPY.noticeConfirmedTitle;
    case "cancelled":
      return PHASE2_COPY.noticeCancelledTitle;
    case "unformed":
      return PHASE2_COPY.noticeUnformedTitle;
    case "host_confirm_reminder":
      return PHASE2_COPY.noticeReminderTitle;
    case "member_removed":
      return PHASE2_COPY.noticeRemovedTitle;
    default:
      return "正式通知";
  }
}

export function noticeDetailLead(kind: string, title: string): string {
  switch (kind) {
    case "confirmed":
      return actionCopy(PHASE2_COPY.noticeConfirmedLead, { title });
    case "cancelled":
      return actionCopy(PHASE2_COPY.noticeCancelledLead, { title });
    case "unformed":
      return actionCopy(PHASE2_COPY.noticeUnformedLead, { title });
    case "host_confirm_reminder":
      return actionCopy(PHASE2_COPY.noticeReminderLead, { title });
    case "member_removed":
      return actionCopy(PHASE2_COPY.noticeRemovedLead, { title });
    default:
      return title;
  }
}

export function noticeDetailBody(kind: string): string {
  switch (kind) {
    case "confirmed":
      return PHASE2_COPY.noticeConfirmedDetail;
    case "cancelled":
      return PHASE2_COPY.noticeCancelledDetail;
    case "unformed":
      return PHASE2_COPY.noticeUnformedDetail;
    case "host_confirm_reminder":
      return PHASE2_COPY.noticeReminderDetail;
    case "member_removed":
      return PHASE2_COPY.noticeRemovedDetail;
    default:
      return "";
  }
}

/** Places tab search and filters (#65). */
export const PLACE_COPY = {
  searchPlaceholder: "搜索地点名称、地址或关键词",
  clearSearch: "清除搜索",
  openOnly: "仅有活动",
  clearFilters: "清除",
  tagsOpen: "更多标签",
  tagSheetTitle: "按标签找地点",
  tagSheetSubtitle: "会帮你找出同时符合这些标签的地方。",
  tagSheetApply: "用这些标签看看",
  tagSheetCancel: "取消",
  tagSheetReset: "重置",
  filteredEmptyTitle: "没搜到符合的地方",
  filteredEmptyBody: "换个关键词，或者放宽一点筛选试试？",
  clearConditions: "清除条件",
  suitablePrefix: "适合 ",
  resultCountAll: "共",
  resultCountFiltered: "找到",
  resultCountMore: "已显示",
} as const;

/** Share poster (task #63): entries, preview dialog, actions and fixed print copy. */
export const POSTER_COPY = {
  entry: "生成海报",
  placeShare: "分享地点 ↗",
  placeShareTitle: "分享地点",
  placeShareBody: "分享公开地点页，让朋友也来看看这个好去处。",
  placeShareCopy: "复制地点链接",
  placeShareCopied: "地点链接已复制",
  placeShareCopyFailed: "复制失败，请手动复制链接",
  dialogTitle: "分享海报",
  loading: "正在生成海报…",
  saveWeb: "下载图片",
  saveNative: "保存图片",
  copy: "复制图片",
  share: "系统分享",
  close: "完成",
  retry: "重试",
  errorTitle: "海报暂时没画出来",
  errorGeneric: "海报没画出来，再试一次看看",
  errorLinkTooLong: "链接太长，暂时画不成海报",
  saved: "已保存图片",
  downloaded: "已开始下载图片",
  saveFailed: "保存失败，请重试",
  copied: "已复制图片",
  copyFailed: "复制失败，请重试",
  shared: "已打开系统分享",
  shareFailed: "分享没成功，可以保存图片再发",
  unavailable: "当前设备还不支持这个操作，换个方式试试吧",
  qrTooLong: "链接太长，暂时画不成海报",
  qrTooDense: "链接太长，暂时画不成海报",
  urlTooLong: "链接太长，暂时画不成海报",
  renderFailed: "海报没画出来，再试一次看看",
  brand: "GoMate",
  issuePrefix: "周末号外",
  placeBadge: "地点",
  typeTagPlace: "地点",
  hostPrefix: "发起人",
  locationPrefix: "地点 · ",
  addressPrefix: "地址 · ",
  suitablePrefix: "适合 ",
  activitiesSuffix: " 个活动可加入",
  noActivities: "暂无活动，先去踩个点",
  qrHintActivity: "长按扫码，一起去",
  qrHintPlace: "长按扫码，看看这儿",
  signLine1: "GoMate · 把周末想出去走走的人",
  signLine2: "凑到一起",
  footerLeft: "周末号外 · GoMate",
  footerRight: "把周末想出去走走的人凑到一起",
} as const;
