import { z } from "@hono/zod-openapi";
import { AVATAR_SEED_SOURCE } from "../modules/avatar-media";
import {
  ActivityLifecycleSchema as ContractActivityLifecycleSchema,
  ActivityPublicSchema as ContractActivityPublicSchema,
  ActivityTypeSchema as ContractActivityTypeSchema,
  AppearanceSchema as ContractAppearanceSchema,
  MeSchema as ContractMeSchema,
} from "@gomate/api-contract";

export const ErrorResponseSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    code: z.string(),
    request_id: z.string(),
    errors: z.array(z.object({ path: z.string(), code: z.string() })).optional(),
  })
  .passthrough()
  .openapi("Problem");

export const AppearanceSchema = z
  .object(ContractAppearanceSchema.shape)
  .strict()
  .openapi("Appearance");

export const MeSchema = z.object(ContractMeSchema.shape).openapi("Me");

export const PatchMeBodySchema = z
  .object({
    nickname: z.string().min(1).max(30).optional(),
    bio: z.string().max(200).nullable().optional(),
    gender: z.enum(["male", "female", "other"]).nullable().optional(),
    appearance: AppearanceSchema.optional(),
  })
  .strict();

export const CitySchema = z.object({ id: z.string(), name: z.string() }).openapi("City");
export const TagSchema = z.object({ id: z.string(), name: z.string() }).openapi("Tag");

export const LocationPublicSchema = z
  .object({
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
  })
  .openapi("LocationPublic");

export const ActivityTypeSchema = ContractActivityTypeSchema;
export const ActivityLifecycleSchema = ContractActivityLifecycleSchema;
export const ActivityPublicSchema = z
  .object(ContractActivityPublicSchema.shape)
  .openapi("ActivityPublic");

export const ActivityViewerSchema = z
  .object({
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
  })
  .openapi("ActivityViewer");

export const ActivityDetailSchema = ActivityPublicSchema.extend({
  viewer: ActivityViewerSchema.nullable(),
}).openapi("ActivityDetail");

export const ActivityMemberSchema = z
  .object({
    user_id: z.string(),
    nickname: z.string().nullable(),
    avatar_url: z.string().nullable(),
    role: z.enum(["host", "member"]),
    joined_at: z.string(),
    left_at: z.string().nullable(),
    left_reason: z.enum(["withdrawn", "removed"]).nullable(),
  })
  .openapi("ActivityMember");

export const RemoveMemberResultSchema = z
  .object({ removed: z.literal(true), user_id: z.string() })
  .openapi("RemoveMemberResult");

export const PublishActivityBodySchema = z
  .object({
    request_key: z.string().min(1).max(64),
    title: z.string().min(1).max(60),
    description: z.string().max(2000).default(""),
    primary_location_id: z.string().min(1),
    type: ActivityTypeSchema,
    tag_ids: z.array(z.string()).default([]),
    starts_at: z.string().datetime(),
    ends_at: z.string().datetime(),
    capacity: z.number().int().min(2).max(100),
    is_multi_stop: z.boolean().default(false),
  })
  .strict();

export const PatchActivityBodySchema = z
  .object({
    plan_revision: z.number().int().min(1),
    title: z.string().min(1).max(60).optional(),
    description: z.string().max(2000).optional(),
    type: ActivityTypeSchema.optional(),
    tag_ids: z.array(z.string()).optional(),
    capacity: z.number().int().min(2).max(100).optional(),
    is_multi_stop: z.boolean().optional(),
    starts_at: z.string().datetime().optional(),
    ends_at: z.string().datetime().optional(),
    primary_location_id: z.string().min(1).optional(),
  })
  .strict();

export const PlanRevisionBodySchema = z.object({ plan_revision: z.number().int().min(1) }).strict();

export const EmptyBodySchema = z.object({}).strict();

export const ListLocationsQuerySchema = z.object({
  city_id: z.string().optional(),
  q: z.string().optional(),
  type: ActivityTypeSchema.optional(),
  tag_ids: z.string().optional(),
  has_open: z.literal("1").optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const ListActivitiesQuerySchema = z.object({
  city_id: z.string().optional(),
  location_id: z.string().optional(),
  type: ActivityTypeSchema.optional(),
  tag_ids: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const MyActivitiesQuerySchema = z.object({
  role: z.enum(["joined", "hosted"]).optional(),
  when: z.enum(["upcoming", "past"]).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const IdParamsSchema = z.object({ id: z.string().min(1) });

// Better Auth's default user ids are 32 random alphanumeric characters; UUIDs
// cover test fixtures and legacy accounts. The seed is only a hash input (no
// database lookup), so either shape renders a Doodles avatar. Random avatars
// use the same seed shape (generated client-side).
const AVATAR_SEED_PATTERN = AVATAR_SEED_SOURCE;

export const AvatarSeedParamsSchema = z.object({
  seed: z.string().regex(new RegExp(`^${AVATAR_SEED_PATTERN}$`), "Invalid avatar seed"),
});

// POST /v1/me/avatar/generated: store a client-generated seed as the user's
// Doodles avatar. Strict so unknown fields are rejected like other bodies.
export const GenerateAvatarBodySchema = z
  .object({
    seed: z.string().regex(new RegExp(`^${AVATAR_SEED_PATTERN}$`), "Invalid avatar seed"),
  })
  .strict();

// The runtime route matches the whole `/v1/avatars/{seed}.svg` segment (Hono
// cannot suffix a path parameter), so it validates `{seed}.svg` and strips the
// extension. The OpenAPI document declares the public shape via
// AvatarSeedParamsSchema on `/v1/avatars/{seed}.svg` (see app.ts).
export const AvatarSeedFileParamsSchema = z.object({
  seed: z
    .string()
    .regex(new RegExp(`^${AVATAR_SEED_PATTERN}\\.svg$`), "Invalid avatar seed")
    .transform((value) => value.slice(0, -4)),
});

export const MediaAvatarParamsSchema = z.object({
  user_id: z.string().regex(new RegExp(`^${AVATAR_SEED_PATTERN}$`), "Invalid user id"),
  file: z.string().regex(/^[0-9a-f]{16}\.(?:jpg|png|webp)$/u, "Invalid avatar file"),
});

export const MemberParamsSchema = z.object({
  id: z.string().min(1),
  user_id: z.string().min(1),
});

export const UnreadTotalsSchema = z
  .object({
    total: z.number().int(),
    direct: z.number().int(),
    activity_group: z.number().int(),
    notices: z.number().int(),
  })
  .openapi("UnreadTotals");

export const BlockedUserSchema = z
  .object({
    user_id: z.string(),
    nickname: z.string().nullable(),
    avatar_url: z.string().nullable(),
    created_at: z.string(),
  })
  .openapi("BlockedUser");

export const CreateBlockBodySchema = z.object({ user_id: z.string().min(1) }).strict();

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

export const MessageSchema = z
  .object({
    id: z.string(),
    conversation_id: z.string(),
    kind: MessageKindSchema,
    sender: MessageSenderSchema.nullable(),
    body: z.string().nullable(),
    context_activity_id: z.string().nullable(),
    hidden: z.boolean(),
    created_at: z.string(),
  })
  .openapi("Message");

export const ConversationSchema = z
  .object({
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
  })
  .openapi("Conversation");

export const ConversationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
  updated_since: z.string().datetime({ offset: true }).optional(),
});

export const ConversationListResponseSchema = z.object({
  items: z.array(ConversationSchema),
  next_cursor: z.string().nullable(),
  synced_at: z.string(),
});

export const ConversationMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  before: z.string().regex(/^\d+$/u).optional(),
  after: z.string().regex(/^\d+$/u).optional(),
});

export const UpdateAnnouncementBodySchema = z.object({ body: z.string().nullable() }).strict();

export const MarkReadBodySchema = z
  .object({
    last_read_message_id: z.string().regex(/^\d+$/u),
    join_no: z.number().int().min(1).optional(),
  })
  .strict();

export const ReadStateSchema = z
  .object({
    last_read_message_id: z.string(),
    unread_count: z.number().int(),
  })
  .openapi("ReadState");

export const PostMessageBodySchema = z
  .object({
    op_key: z.string().min(1),
    body: z.string(),
    context_activity_id: z.string().min(1).nullable().optional(),
  })
  .strict();

export const AskHostBodySchema = z
  .object({
    op_key: z.string().min(1),
    body: z.string(),
  })
  .strict();

export const AskHostResultSchema = z
  .object({
    conversation_id: z.string(),
    message: MessageSchema,
  })
  .openapi("AskHostResult");

export const ReportMessageBodySchema = z
  .object({
    message_reason: z.enum(["spam", "harassment", "unsafe", "other"]),
    note: z.string().max(200).optional(),
  })
  .strict();

export const MessageReportResultSchema = z
  .object({
    id: z.string(),
    status: z.enum(["open", "resolved", "dismissed"]),
  })
  .openapi("MessageReportResult");

export const NoticeKindSchema = z.enum([
  "confirmed",
  "cancelled",
  "unformed",
  "host_confirm_reminder",
  "member_removed",
]);

export const NoticeActivitySchema = z
  .object({
    id: z.string(),
    title: z.string(),
    starts_at: z.string(),
    ends_at: z.string(),
    timezone: z.string(),
    primary_location_name: z.string(),
  })
  .openapi("NoticeActivity");

export const NoticeFactsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const NoticeSchema = z
  .object({
    id: z.string(),
    kind: NoticeKindSchema,
    activity: NoticeActivitySchema,
    occurred_at: z.string(),
    created_at: z.string(),
    read_at: z.string().nullable(),
    facts: NoticeFactsSchema,
  })
  .openapi("Notice");

export const NoticeListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
});

export const NoticeReadResultSchema = z
  .object({
    id: z.string(),
    read_at: z.string(),
  })
  .openapi("NoticeReadResult");

export const NoticeReadAllResultSchema = z
  .object({
    updated: z.number().int(),
  })
  .openapi("NoticeReadAllResult");

export const NativeSignInBodySchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

export const NativeSignUpBodySchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(8).max(128),
  })
  .strict();

export const NativeTokenResponseSchema = z
  .object({
    access_token: z.string(),
    refresh_token: z.string(),
    token_type: z.literal("Bearer"),
    expires_in: z.number().int(),
    scope: z.string(),
  })
  .openapi("NativeTokenResponse");
