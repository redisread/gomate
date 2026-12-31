import { z } from "zod";

export const AppearanceSchema = z
  .object({
    theme: z.enum(["warm", "forest", "sea", "sakura"]),
    mode: z.enum(["system", "light", "dark"]),
    festive_decorations: z.boolean(),
  })
  .strict();

export const MeSchema = z.object({
  user_id: z.string(),
  name: z.string(),
  nickname: z.string().nullable(),
  email: z.string(),
  email_verified: z.boolean(),
  avatar_url: z.string().nullable(),
  bio: z.string().nullable(),
  gender: z.enum(["male", "female", "other"]).nullable(),
  role: z.enum(["user", "admin"]),
  status: z.enum(["active", "suspended", "banned", "deleted"]),
  appearance: AppearanceSchema,
  created_at: z.string(),
});

export const ActivityTypeSchema = z.enum([
  "travel",
  "citywalk",
  "hiking",
  "food_and_drink",
  "other",
]);

export const ActivityLifecycleSchema = z.enum([
  "pending_confirmation",
  "confirmed",
  "in_progress",
  "ended",
  "cancelled",
  "unformed",
]);

export const CitySchema = z.object({ id: z.string(), name: z.string() });
export const TagSchema = z.object({ id: z.string(), name: z.string() });

export const LocationPublicSchema = z.object({
  id: z.string(),
  region_id: z.string(),
  name: z.string(),
  description: z.string(),
  address: z.string().nullable(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  suitable_activity_types: z.array(z.enum(["travel", "citywalk", "hiking", "food_and_drink"])),
  tags: z.array(TagSchema),
  images: z.array(z.string()),
  open_activity_count: z.number().int(),
});

export const ActivityPublicSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  type: ActivityTypeSchema,
  tags: z.array(TagSchema),
  primary_location: z.object({
    id: z.string(),
    name: z.string(),
    address: z.string().nullable(),
    cover_image: z.string().nullable(),
  }),
  is_multi_stop: z.boolean(),
  starts_at: z.string(),
  ends_at: z.string(),
  timezone: z.string(),
  capacity: z.number().int(),
  going_count: z.number().int(),
  spots_left: z.number().int(),
  recruitment_open: z.boolean(),
  lifecycle: ActivityLifecycleSchema,
  plan_revision: z.number().int(),
  confirmed_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  host: z.object({
    nickname: z.string().nullable(),
    avatar_url: z.string().nullable(),
  }),
  created_at: z.string(),
  updated_at: z.string(),
});

export const ActivityViewerSchema = z.object({
  role: z.enum(["host", "member", "none", "former_member"]),
  joined: z.boolean(),
  membership: z.object({ joined_at: z.string(), join_no: z.number().int() }).nullable(),
  conversation_id: z.string().nullable(),
  left_reason: z.enum(["withdrawn", "removed"]).nullable(),
  can_join: z.boolean(),
  can_leave: z.boolean(),
  can_confirm: z.boolean(),
  can_edit: z.boolean(),
  can_cancel: z.boolean(),
  can_remove_members: z.boolean(),
  can_read_group: z.boolean(),
  can_ask_host: z.boolean(),
  can_view_members: z.boolean(),
});

export const ActivityDetailSchema = ActivityPublicSchema.extend({
  viewer: ActivityViewerSchema.nullable(),
});

export const ActivityMemberSchema = z.object({
  user_id: z.string(),
  nickname: z.string().nullable(),
  avatar_url: z.string().nullable(),
  role: z.enum(["host", "member"]),
  joined_at: z.string(),
  left_at: z.string().nullable(),
  left_reason: z.enum(["withdrawn", "removed"]).nullable(),
});

export const RemoveMemberResultSchema = z.object({
  removed: z.literal(true),
  user_id: z.string(),
});

export const PublishActivityInputSchema = z.object({
  requestKey: z.string().min(1).max(64),
  title: z.string().min(1).max(60),
  description: z.string().max(2000).default(""),
  primaryLocationId: z.string().min(1),
  type: ActivityTypeSchema,
  tagIds: z.array(z.string()).default([]),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  capacity: z.number().int().min(2).max(100),
  isMultiStop: z.boolean().default(false),
});

export const PatchActivityInputSchema = z.object({
  id: z.string().min(1),
  planRevision: z.number().int().min(1),
  title: z.string().min(1).max(60).optional(),
  description: z.string().max(2000).optional(),
  type: ActivityTypeSchema.optional(),
  tagIds: z.array(z.string()).optional(),
  capacity: z.number().int().min(2).max(100).optional(),
  isMultiStop: z.boolean().optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  primaryLocationId: z.string().min(1).optional(),
});

export const ActivityIdInputSchema = z.object({ id: z.string().min(1) });
export const ActivityMemberInputSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
});
export const ActivityPlanRevisionInputSchema = z.object({
  id: z.string().min(1),
  planRevision: z.number().int().min(1),
});
export const MyActivitiesInputSchema = z.object({
  role: z.enum(["joined", "hosted"]).optional(),
  when: z.enum(["upcoming", "past"]).optional(),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().nullable().default(null),
});
export const ActivityMembersOutputSchema = z.object({
  items: z.array(ActivityMemberSchema),
});
export const MyActivitiesOutputSchema = z.object({
  items: z.array(ActivityDetailSchema),
  next_cursor: z.string().nullable(),
});

export const UnreadTotalsSchema = z.object({
  total: z.number().int(),
  direct: z.number().int(),
  activity_group: z.number().int(),
  notices: z.number().int(),
});

export const BlockedUserSchema = z.object({
  user_id: z.string(),
  nickname: z.string().nullable(),
  avatar_url: z.string().nullable(),
  created_at: z.string(),
});

export const MessageKindSchema = z.enum([
  "text",
  "dm_request",
  "announcement_changed",
  "announcement_withdrawn",
  "activity_confirmed",
]);

export const MessageSenderSchema = z.object({
  user_id: z.string(),
  nickname: z.string().nullable(),
  avatar_url: z.string().nullable(),
});

export const MessageSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  kind: MessageKindSchema,
  sender: MessageSenderSchema.nullable(),
  body: z.string().nullable(),
  context_activity_id: z.string().nullable(),
  hidden: z.boolean(),
  created_at: z.string(),
});

export const ConversationSchema = z.object({
  id: z.string(),
  kind: z.enum(["activity_group", "direct"]),
  activity_id: z.string().nullable(),
  activity: z
    .object({
      id: z.string(),
      title: z.string(),
      lifecycle: ActivityLifecycleSchema,
      starts_at: z.string(),
      timezone: z.string(),
    })
    .nullable(),
  peer: z
    .object({
      user_id: z.string(),
      nickname: z.string().nullable(),
      avatar_url: z.string().nullable(),
    })
    .nullable(),
  announcement: z
    .object({
      body: z.string(),
      revision: z.number().int(),
      updated_at: z.string(),
    })
    .nullable(),
  membership: z
    .object({
      join_no: z.number().int(),
      after_message_id: z.string(),
      role: z.enum(["host", "member"]),
    })
    .nullable(),
  last_read_message_id: z.string(),
  first_unread_message_id: z.string().nullable(),
  unread_count: z.number().int(),
  last_message: z
    .object({
      id: z.string(),
      kind: MessageKindSchema,
      preview: z.string(),
      sender_nickname: z.string().nullable(),
      created_at: z.string(),
    })
    .nullable(),
  can_send: z.boolean(),
  can_change_announcement: z.boolean(),
  read_only: z.boolean(),
  blocked_by_me: z.boolean(),
  blocked_me: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const ConversationListSchema = z.object({
  items: z.array(ConversationSchema),
  next_cursor: z.string().nullable(),
  synced_at: z.string(),
});

export const MessageListSchema = z.object({
  items: z.array(MessageSchema),
  next_cursor: z.string().nullable(),
});

export const ReadStateSchema = z.object({
  last_read_message_id: z.string(),
  unread_count: z.number().int(),
});

export const SendMessageResultSchema = z.object({
  message: MessageSchema,
  replayed: z.boolean(),
});

export const AskHostResultSchema = z.object({
  conversation_id: z.string(),
  message: MessageSchema,
});

export const MessageReportResultSchema = z.object({
  id: z.string(),
  status: z.enum(["open", "resolved", "dismissed"]),
});

export const NoticeKindSchema = z.enum([
  "confirmed",
  "cancelled",
  "unformed",
  "host_confirm_reminder",
  "member_removed",
]);

export const NoticeActivitySchema = z.object({
  id: z.string(),
  title: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  timezone: z.string(),
  primary_location_name: z.string(),
});

export const NoticeFactsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const NoticeSchema = z.object({
  id: z.string(),
  kind: NoticeKindSchema,
  activity: NoticeActivitySchema,
  occurred_at: z.string(),
  created_at: z.string(),
  read_at: z.string().nullable(),
  facts: NoticeFactsSchema,
});

export const NoticeListSchema = z.object({
  items: z.array(NoticeSchema),
  next_cursor: z.string().nullable(),
  unread_count: z.number().int(),
});

export const NoticeReadResultSchema = z.object({
  id: z.string(),
  read_at: z.string(),
});

export const NoticeReadAllResultSchema = z.object({
  updated: z.number().int(),
});
