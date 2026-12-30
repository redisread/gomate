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

const TagSchema = z.object({ id: z.string(), name: z.string() });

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
