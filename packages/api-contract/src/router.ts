import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  ActivityDetailSchema,
  ActivityMemberSchema,
  ActivityIdInputSchema,
  ActivityMemberInputSchema,
  ActivityMembersOutputSchema,
  ActivityPlanRevisionInputSchema,
  ActivityPublicSchema,
  ActivityTypeSchema,
  CitySchema,
  LocationPublicSchema,
  MeSchema,
  MyActivitiesInputSchema,
  MyActivitiesOutputSchema,
  PatchActivityInputSchema,
  PublishActivityInputSchema,
  RemoveMemberResultSchema,
  TagSchema,
} from "./schemas";

const ActivitiesListInputSchema = z.object({
  cityId: z.string().optional(),
  locationId: z.string().optional(),
  type: ActivityTypeSchema.optional(),
  tagIds: z.array(z.string()).default([]),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().nullable().default(null),
});

const ActivitiesListOutputSchema = z.object({
  items: z.array(ActivityPublicSchema),
  next_cursor: z.string().nullable(),
});

const CatalogListOutputSchema = z.object({
  items: z.array(CitySchema),
});
const TagsListOutputSchema = z.object({
  items: z.array(TagSchema),
});
const LocationsListInputSchema = z.object({
  cityId: z.string().optional(),
  q: z.string().optional(),
  type: ActivityTypeSchema.optional(),
  tagIds: z.array(z.string()).default([]),
  hasOpen: z.boolean().default(false),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().nullable().default(null),
});
const LocationsListOutputSchema = z.object({
  items: z.array(LocationPublicSchema),
  next_cursor: z.string().nullable(),
});
const IdInputSchema = z.object({ id: z.string().min(1) });

export type Me = z.infer<typeof MeSchema>;
export type ActivityPublic = z.infer<typeof ActivityPublicSchema>;
export type ActivityDetail = z.infer<typeof ActivityDetailSchema>;
export type City = z.infer<typeof CitySchema>;
export type Tag = z.infer<typeof TagSchema>;
export type LocationPublic = z.infer<typeof LocationPublicSchema>;
export type ActivitiesListInput = z.infer<typeof ActivitiesListInputSchema>;
export type ActivitiesList = {
  items: ActivityPublic[];
  next_cursor: string | null;
};
export type ActivityMember = z.infer<typeof ActivityMemberSchema>;
export type MyActivitiesInput = z.infer<typeof MyActivitiesInputSchema>;
export type PublishActivityInput = z.infer<typeof PublishActivityInputSchema>;
export type PatchActivityInput = z.infer<typeof PatchActivityInputSchema>;
export type LocationsListInput = z.infer<typeof LocationsListInputSchema>;
export type LocationsList = {
  items: LocationPublic[];
  next_cursor: string | null;
};

export interface ApiContractContext {
  requestId: string;
  userId: string | null;
  meGet: () => Promise<Me>;
  catalogCities: () => Promise<{ items: City[] }>;
  catalogTags: () => Promise<{ items: Tag[] }>;
  activitiesList: (input: ActivitiesListInput) => Promise<ActivitiesList>;
  activitiesGet: (id: string, viewerId: string | null) => Promise<ActivityDetail>;
  activitiesMembers: (
    id: string,
    userId: string,
  ) => Promise<z.infer<typeof ActivityMembersOutputSchema>>;
  activitiesMyList: (
    userId: string,
    input: MyActivitiesInput,
  ) => Promise<z.infer<typeof MyActivitiesOutputSchema>>;
  activitiesPublish: (userId: string, input: PublishActivityInput) => Promise<ActivityDetail>;
  activitiesPatch: (userId: string, input: PatchActivityInput) => Promise<ActivityDetail>;
  activitiesJoin: (
    userId: string,
    input: z.infer<typeof ActivityPlanRevisionInputSchema>,
  ) => Promise<ActivityDetail>;
  activitiesLeave: (
    userId: string,
    input: z.infer<typeof ActivityIdInputSchema>,
  ) => Promise<ActivityDetail>;
  activitiesConfirm: (
    userId: string,
    input: z.infer<typeof ActivityPlanRevisionInputSchema>,
  ) => Promise<ActivityDetail>;
  activitiesCancel: (
    userId: string,
    input: z.infer<typeof ActivityIdInputSchema>,
  ) => Promise<ActivityDetail>;
  activitiesRemoveMember: (
    userId: string,
    input: z.infer<typeof ActivityMemberInputSchema>,
  ) => Promise<z.infer<typeof RemoveMemberResultSchema>>;
  locationsList: (input: LocationsListInput) => Promise<LocationsList>;
  locationsGet: (id: string) => Promise<LocationPublic>;
}

const t = initTRPC.context<ApiContractContext>().create({
  isDev: false,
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
    get: protectedProcedure.output(MeSchema).query(({ ctx }) => ctx.meGet()),
  }),
  catalog: t.router({
    cities: t.procedure.output(CatalogListOutputSchema).query(({ ctx }) => ctx.catalogCities()),
    tags: t.procedure.output(TagsListOutputSchema).query(({ ctx }) => ctx.catalogTags()),
  }),
  activities: t.router({
    list: t.procedure
      .input(ActivitiesListInputSchema)
      .output(ActivitiesListOutputSchema)
      .query(({ ctx, input }) => ctx.activitiesList(input)),
    get: t.procedure
      .input(IdInputSchema)
      .output(ActivityDetailSchema)
      .query(({ ctx, input }) => {
        return ctx.activitiesGet(input.id, ctx.userId);
      }),
    members: protectedProcedure
      .input(ActivityIdInputSchema)
      .output(ActivityMembersOutputSchema)
      .query(({ ctx, input }) => ctx.activitiesMembers(input.id, ctx.userId!)),
    myList: protectedProcedure
      .input(MyActivitiesInputSchema)
      .output(MyActivitiesOutputSchema)
      .query(({ ctx, input }) => ctx.activitiesMyList(ctx.userId!, input)),
    publish: protectedProcedure
      .input(PublishActivityInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesPublish(ctx.userId!, input)),
    patch: protectedProcedure
      .input(PatchActivityInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesPatch(ctx.userId!, input)),
    join: protectedProcedure
      .input(ActivityPlanRevisionInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesJoin(ctx.userId!, input)),
    leave: protectedProcedure
      .input(ActivityIdInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesLeave(ctx.userId!, input)),
    confirm: protectedProcedure
      .input(ActivityPlanRevisionInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesConfirm(ctx.userId!, input)),
    cancel: protectedProcedure
      .input(ActivityIdInputSchema)
      .output(ActivityDetailSchema)
      .mutation(({ ctx, input }) => ctx.activitiesCancel(ctx.userId!, input)),
    removeMember: protectedProcedure
      .input(ActivityMemberInputSchema)
      .output(RemoveMemberResultSchema)
      .mutation(({ ctx, input }) => ctx.activitiesRemoveMember(ctx.userId!, input)),
  }),
  locations: t.router({
    list: t.procedure
      .input(LocationsListInputSchema)
      .output(LocationsListOutputSchema)
      .query(({ ctx, input }) => ctx.locationsList(input)),
    get: t.procedure
      .input(IdInputSchema)
      .output(LocationPublicSchema)
      .query(({ ctx, input }) => {
        return ctx.locationsGet(input.id);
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

const TRPC_PROBLEM_CODES: Record<string, { code: string; status: number }> = {
  BAD_REQUEST: { code: "validation_failed", status: 400 },
  UNAUTHORIZED: { code: "unauthenticated", status: 401 },
  FORBIDDEN: { code: "forbidden", status: 403 },
  NOT_FOUND: { code: "not_found", status: 404 },
  TIMEOUT: { code: "internal_error", status: 408 },
  CONFLICT: { code: "internal_error", status: 409 },
  PRECONDITION_FAILED: { code: "internal_error", status: 412 },
  PAYLOAD_TOO_LARGE: { code: "payload_too_large", status: 413 },
  METHOD_NOT_SUPPORTED: { code: "internal_error", status: 405 },
  TOO_MANY_REQUESTS: { code: "rate_limited", status: 429 },
  INTERNAL_SERVER_ERROR: { code: "internal_error", status: 500 },
};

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

  const mapped = TRPC_PROBLEM_CODES[error.code ?? ""] ?? {
    code: "internal_error",
    status: 500,
  };
  return { ...mapped, title: mapped.code, request_id: requestId };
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
