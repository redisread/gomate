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
  ActivityViewerSchema,
  AppearanceSchema,
  AskHostResultSchema,
  BlockedUserSchema,
  CitySchema,
  ConversationListSchema,
  ConversationSchema,
  LocationPublicSchema,
  MeSchema,
  MyActivitiesInputSchema,
  MyActivitiesOutputSchema,
  PatchActivityInputSchema,
  PublishActivityInputSchema,
  RemoveMemberResultSchema,
  MessageListSchema,
  MessageReportResultSchema,
  NoticeListSchema,
  NoticeReadAllResultSchema,
  NoticeReadResultSchema,
  NoticeSchema,
  ReadStateSchema,
  SendMessageResultSchema,
  TagSchema,
  UnreadTotalsSchema,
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

const PatchMeInputSchema = z
  .object({
    nickname: z.string().optional(),
    bio: z.string().nullable().optional(),
    gender: z.enum(["male", "female", "other"]).nullable().optional(),
    appearance: AppearanceSchema.optional(),
  })
  .strict();
const SeedInputSchema = z
  .object({
    seed: z
      .string()
      .regex(
        /^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[A-Za-z0-9]{32})$/u,
      ),
  })
  .strict();
const UserInputSchema = z.object({ userId: z.string().min(1) }).strict();
const ConversationListInputSchema = z
  .object({
    limit: z.number().int().min(1).max(50).default(20),
    cursor: z.string().nullable().default(null),
    updatedSince: z.string().datetime({ offset: true }).nullable().default(null),
  })
  .strict();
const ConversationIdInputSchema = z.object({ id: z.string().min(1) }).strict();
const AnnouncementInputSchema = z
  .object({ id: z.string().min(1), body: z.string().nullable() })
  .strict();
const ReadConversationInputSchema = z
  .object({
    id: z.string().min(1),
    lastReadMessageId: z.string().regex(/^\d+$/u),
    joinNo: z.number().int().min(1).optional(),
  })
  .strict();
const MessagesListInputSchema = z
  .object({
    conversationId: z.string().min(1),
    limit: z.number().int().min(1).max(50).default(30),
    before: z.string().regex(/^\d+$/u).nullable().default(null),
    after: z.string().regex(/^\d+$/u).nullable().default(null),
  })
  .strict();
const SendMessageInputSchema = z
  .object({
    conversationId: z.string().min(1),
    opKey: z.string().min(1),
    body: z.string(),
    contextActivityId: z.string().min(1).nullable().default(null),
  })
  .strict();
const AskHostInputSchema = z
  .object({
    activityId: z.string().min(1),
    opKey: z.string().min(1),
    body: z.string(),
  })
  .strict();
const ReportMessageInputSchema = z
  .object({
    messageId: z.string().min(1),
    messageReason: z.enum(["spam", "harassment", "unsafe", "other"]),
    note: z.string().max(200).optional(),
  })
  .strict();
const NoticeListInputSchema = z
  .object({
    limit: z.number().int().min(1).max(50).default(20),
    cursor: z.string().nullable().default(null),
  })
  .strict();

export type Me = z.infer<typeof MeSchema>;
export type Appearance = z.infer<typeof AppearanceSchema>;
export type ActivityViewer = z.infer<typeof ActivityViewerSchema>;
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
export type PatchMeInput = z.infer<typeof PatchMeInputSchema>;
export type ConversationListInput = z.infer<typeof ConversationListInputSchema>;
export type AnnouncementInput = z.infer<typeof AnnouncementInputSchema>;
export type ReadConversationInput = z.infer<typeof ReadConversationInputSchema>;
export type MessagesListInput = z.infer<typeof MessagesListInputSchema>;
export type SendMessageInput = z.infer<typeof SendMessageInputSchema>;
export type AskHostInput = z.infer<typeof AskHostInputSchema>;
export type ReportMessageInput = z.infer<typeof ReportMessageInputSchema>;
export type NoticeListInput = z.infer<typeof NoticeListInputSchema>;
export type Unread = z.infer<typeof UnreadTotalsSchema>;
export type BlockedUsers = { items: z.infer<typeof BlockedUserSchema>[] };
export type ConversationList = z.infer<typeof ConversationListSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type Message = z.infer<typeof MessageListSchema>["items"][number];
export type MessageList = z.infer<typeof MessageListSchema>;
export type ReadState = z.infer<typeof ReadStateSchema>;
export type SendMessageResult = z.infer<typeof SendMessageResultSchema>;
export type AskHostResult = z.infer<typeof AskHostResultSchema>;
export type MessageReportResult = z.infer<typeof MessageReportResultSchema>;
export type Notice = z.infer<typeof NoticeSchema>;
export type NoticeActivity = Notice["activity"];
export type RemoveMemberResult = z.infer<typeof RemoveMemberResultSchema>;
export type NoticeList = z.infer<typeof NoticeListSchema>;
export type NoticeReadResult = z.infer<typeof NoticeReadResultSchema>;
export type NoticeReadAllResult = z.infer<typeof NoticeReadAllResultSchema>;

export interface ApiContractContext {
  requestId: string;
  requestIp: string;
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
  mePatch: (input: PatchMeInput) => Promise<Me>;
  meDeleteAvatar: () => Promise<Me>;
  meSaveGeneratedAvatar: (seed: string) => Promise<Me>;
  meSendVerificationEmail: () => Promise<null>;
  meUnread: () => Promise<Unread>;
  meListBlocks: () => Promise<BlockedUsers>;
  meBlockUser: (userId: string) => Promise<null>;
  meUnblockUser: (userId: string) => Promise<null>;
  conversationsList: (input: ConversationListInput) => Promise<ConversationList>;
  conversationGet: (id: string) => Promise<Conversation>;
  conversationAnnouncement: (id: string, body: string | null) => Promise<Conversation>;
  conversationRead: (id: string, input: ReadConversationInput) => Promise<ReadState>;
  messagesList: (conversationId: string, input: MessagesListInput) => Promise<MessageList>;
  messageSend: (conversationId: string, input: SendMessageInput) => Promise<SendMessageResult>;
  askHost: (activityId: string, input: AskHostInput) => Promise<AskHostResult>;
  messageReport: (messageId: string, input: ReportMessageInput) => Promise<MessageReportResult>;
  noticesList: (input: NoticeListInput) => Promise<NoticeList>;
  noticeGet: (id: string) => Promise<z.infer<typeof NoticeSchema>>;
  noticeRead: (id: string) => Promise<NoticeReadResult>;
  noticesReadAll: () => Promise<NoticeReadAllResult>;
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
        ...(details.extra ?? {}),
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
    patch: protectedProcedure
      .input(PatchMeInputSchema)
      .output(MeSchema)
      .mutation(({ ctx, input }) => ctx.mePatch(input)),
    deleteAvatar: protectedProcedure.output(MeSchema).mutation(({ ctx }) => ctx.meDeleteAvatar()),
    saveGeneratedAvatar: protectedProcedure
      .input(SeedInputSchema)
      .output(MeSchema)
      .mutation(({ ctx, input }) => ctx.meSaveGeneratedAvatar(input.seed)),
    sendVerificationEmail: protectedProcedure
      .output(z.null())
      .mutation(({ ctx }) => ctx.meSendVerificationEmail()),
    unread: protectedProcedure.output(UnreadTotalsSchema).query(({ ctx }) => ctx.meUnread()),
    listBlocks: protectedProcedure
      .output(z.object({ items: z.array(BlockedUserSchema) }))
      .query(({ ctx }) => ctx.meListBlocks()),
    blockUser: protectedProcedure
      .input(UserInputSchema)
      .output(z.null())
      .mutation(({ ctx, input }) => ctx.meBlockUser(input.userId)),
    unblockUser: protectedProcedure
      .input(UserInputSchema)
      .output(z.null())
      .mutation(({ ctx, input }) => ctx.meUnblockUser(input.userId)),
  }),
  conversations: t.router({
    list: protectedProcedure
      .input(ConversationListInputSchema)
      .output(ConversationListSchema)
      .query(({ ctx, input }) => ctx.conversationsList(input)),
    get: protectedProcedure
      .input(ConversationIdInputSchema)
      .output(ConversationSchema)
      .query(({ ctx, input }) => ctx.conversationGet(input.id)),
    updateAnnouncement: protectedProcedure
      .input(AnnouncementInputSchema)
      .output(ConversationSchema)
      .mutation(({ ctx, input }) => ctx.conversationAnnouncement(input.id, input.body)),
    markRead: protectedProcedure
      .input(ReadConversationInputSchema)
      .output(ReadStateSchema)
      .mutation(({ ctx, input }) => ctx.conversationRead(input.id, input)),
    listMessages: protectedProcedure
      .input(MessagesListInputSchema)
      .output(MessageListSchema)
      .query(({ ctx, input }) => ctx.messagesList(input.conversationId, input)),
    sendMessage: protectedProcedure
      .input(SendMessageInputSchema)
      .output(SendMessageResultSchema)
      .mutation(({ ctx, input }) => ctx.messageSend(input.conversationId, input)),
    askHost: protectedProcedure
      .input(AskHostInputSchema)
      .output(AskHostResultSchema)
      .mutation(({ ctx, input }) => ctx.askHost(input.activityId, input)),
  }),
  messages: t.router({
    report: protectedProcedure
      .input(ReportMessageInputSchema)
      .output(MessageReportResultSchema)
      .mutation(({ ctx, input }) => ctx.messageReport(input.messageId, input)),
  }),
  notices: t.router({
    list: protectedProcedure
      .input(NoticeListInputSchema)
      .output(NoticeListSchema)
      .query(({ ctx, input }) => ctx.noticesList(input)),
    get: protectedProcedure
      .input(ConversationIdInputSchema)
      .output(NoticeSchema)
      .query(({ ctx, input }) => ctx.noticeGet(input.id)),
    markRead: protectedProcedure
      .input(ConversationIdInputSchema)
      .output(NoticeReadResultSchema)
      .mutation(({ ctx, input }) => ctx.noticeRead(input.id)),
    markAllRead: protectedProcedure
      .output(NoticeReadAllResultSchema)
      .mutation(({ ctx }) => ctx.noticesReadAll()),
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
  extra?: Record<string, unknown>;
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
      ...(cause.extra ? { extra: cause.extra } : {}),
      ...(cause.errors ? { errors: cause.errors } : {}),
    };
  }

  if (isZodError(cause)) {
    return {
      code: "validation_failed",
      status: 400,
      title: "validation_failed",
      request_id: requestId,
      errors: cause.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join(".") : "body",
        code: issue.code,
      })),
    };
  }

  const mapped = TRPC_PROBLEM_CODES[error.code ?? ""] ?? {
    code: "internal_error",
    status: 500,
  };
  return { ...mapped, title: mapped.code, request_id: requestId };
}

function isZodError(value: unknown): value is z.ZodError {
  return value instanceof z.ZodError;
}

function isApiError(value: unknown): value is {
  code: string;
  status: number;
  errors?: unknown;
  extra?: Record<string, unknown>;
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
