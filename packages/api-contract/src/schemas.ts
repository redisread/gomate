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
