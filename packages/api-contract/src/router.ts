import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";
import { ActivityPublicSchema, ActivityTypeSchema, MeSchema } from "./schemas";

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
    get: protectedProcedure.output(MeSchema).query(({ ctx }) => ctx.meGet()),
  }),
  activities: t.router({
    list: t.procedure
      .input(ActivitiesListInputSchema)
      .output(ActivitiesListOutputSchema)
      .query(({ ctx, input }) => ctx.activitiesList(input)),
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
