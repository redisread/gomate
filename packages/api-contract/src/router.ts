import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";

const AppearanceSchema = z.object({
  theme: z.enum(["warm", "forest", "sea", "sakura"]),
  mode: z.enum(["system", "light", "dark"]),
  festive_decorations: z.boolean(),
});

const MeSchema = z.object({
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

const ActivityTypeSchema = z.enum(["travel", "citywalk", "hiking", "food_and_drink", "other"]);
const ActivityLifecycleSchema = z.enum([
  "pending_confirmation",
  "confirmed",
  "in_progress",
  "ended",
  "cancelled",
  "unformed",
]);
const TagSchema = z.object({ id: z.string(), name: z.string() });
const ActivityPublicSchema = z.object({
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

const ActivitiesListInputSchema = z.object({
  cityId: z.string().optional(),
  locationId: z.string().optional(),
  type: ActivityTypeSchema.optional(),
  tagIds: z.array(z.string()).default([]),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().nullable().default(null),
});

export type Me = z.infer<typeof MeSchema>;
export type ActivityPublic = z.infer<typeof ActivityPublicSchema>;
export type ActivitiesListInput = z.infer<typeof ActivitiesListInputSchema>;
export type ActivitiesList = {
  items: ActivityPublic[];
  next_cursor: string | null;
};

export interface ApiContractContext {
  requestId: string;
  userId: string | null;
  meGet: () => Promise<Me>;
  activitiesList: (input: ActivitiesListInput) => Promise<ActivitiesList>;
}

const t = initTRPC.context<ApiContractContext>().create({
  errorFormatter({ shape, error, ctx }) {
    const details = problemDetails(error, ctx?.requestId ?? "req_unknown");
    return {
      ...shape,
      message: details.title,
      data: {
        ...shape.data,
        code: details.code,
        httpStatus: details.status,
        requestId: details.request_id,
        ...(details.errors ? { errors: details.errors } : {}),
      },
    };
  },
});

const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.userId === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "unauthenticated" });
  }
  return next({ ctx });
});

export const appRouter = t.router({
  me: t.router({
    get: protectedProcedure.query(({ ctx }) => ctx.meGet()),
  }),
  activities: t.router({
    list: t.procedure.input(ActivitiesListInputSchema).query(({ ctx, input }) => {
      return ctx.activitiesList(input);
    }),
  }),
});

export type AppRouter = typeof appRouter;

export interface ProblemDetails {
  code: string;
  status: number;
  title: string;
  request_id: string;
  errors?: unknown;
}

function problemDetails(
  error: { code?: string; cause?: unknown },
  requestId: string,
): ProblemDetails {
  const cause = error.cause;
  if (isApiError(cause)) {
    return {
      code: cause.code,
      status: cause.status,
      title: cause.code,
      request_id: requestId,
      ...(cause.errors ? { errors: cause.errors } : {}),
    };
  }

  const code = error.code === "UNAUTHORIZED" ? "unauthenticated" : "internal_error";
  const status = code === "unauthenticated" ? 401 : 500;
  return { code, status, title: code, request_id: requestId };
}

function isApiError(value: unknown): value is {
  code: string;
  status: number;
  errors?: unknown;
} {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === "string" && typeof candidate.status === "number";
}

export function trpcResponseMeta(input: {
  ctx: ApiContractContext | undefined;
  errors: readonly { code?: string; cause?: unknown }[];
}): { status?: number; headers?: Headers } {
  const error = input.errors[0];
  if (!error) return {};
  const details = problemDetails(error, input.ctx?.requestId ?? "req_unknown");
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Request-Id": details.request_id,
  });
  if (isApiError(error.cause)) {
    const candidate = error.cause as { headers?: Record<string, string> };
    for (const [name, value] of Object.entries(candidate.headers ?? {})) {
      headers.set(name, value);
    }
  }
  return { status: details.status, headers };
}
