import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
  appRouter,
  trpcResponseMeta,
  type ActivitiesListInput,
  type ApiContractContext,
  type LocationsListInput,
  type MyActivitiesInput,
  type PatchActivityInput,
  type PublishActivityInput,
} from "@gomate/api-contract";
import { authenticateRequest, type EntryMode } from "../http/route-context";
import { ApiError } from "../http/problem";
import type { Env } from "../env";
import {
  activitiesGet,
  catalogCities,
  catalogTags,
  getMe,
  listActivities,
  locationsGet,
  locationsList,
} from "../use-cases/phase2";
import {
  cancelActivity,
  confirmActivity,
  editActivity,
  joinActivity,
  leaveActivity,
  listActivityMembers,
  listMyActivities,
  publishActivity,
  removeActivityMember,
} from "../modules/activities";

export async function handleTrpcRequest(
  request: Request,
  env: Env,
  mode: EntryMode,
  requestId: string,
): Promise<Response> {
  const authentication = await authenticateRequest(request, env, mode);
  if (authentication.reason === "account_inactive") {
    throw new ApiError("account_inactive");
  }
  const context: ApiContractContext = {
    requestId,
    userId: authentication.user?.id ?? null,
    meGet: async () => {
      if (!authentication.user) throw new ApiError("unauthenticated");
      return getMe(authentication.user);
    },
    catalogCities: () => catalogCities(env),
    catalogTags: () => catalogTags(env),
    activitiesList: (input: ActivitiesListInput) => listActivities(env, input),
    activitiesGet: (id, viewerId) => activitiesGet(env, id, viewerId),
    activitiesMembers: (id, userId) => listActivityMembers(env, userId, id),
    activitiesMyList: (userId: string, input: MyActivitiesInput) =>
      listMyActivities(env, userId, {
        role: input.role,
        when: input.when,
        limit: input.limit,
        cursor: input.cursor,
      }),
    activitiesPublish: async (userId: string, input: PublishActivityInput) => {
      const result = await publishActivity(env, userId, {
        request_key: input.requestKey,
        title: input.title,
        description: input.description,
        primary_location_id: input.primaryLocationId,
        type: input.type,
        tag_ids: input.tagIds,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        capacity: input.capacity,
        is_multi_stop: input.isMultiStop,
      });
      return result.detail;
    },
    activitiesPatch: (userId: string, input: PatchActivityInput) =>
      editActivity(env, userId, input.id, {
        plan_revision: input.planRevision,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.tagIds !== undefined ? { tag_ids: input.tagIds } : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.isMultiStop !== undefined ? { is_multi_stop: input.isMultiStop } : {}),
        ...(input.startsAt !== undefined ? { starts_at: input.startsAt } : {}),
        ...(input.endsAt !== undefined ? { ends_at: input.endsAt } : {}),
        ...(input.primaryLocationId !== undefined
          ? { primary_location_id: input.primaryLocationId }
          : {}),
      }),
    activitiesJoin: (userId, input) =>
      joinActivity(env, userId, input.id, input.planRevision).then((result) => result.detail),
    activitiesLeave: (userId, input) => leaveActivity(env, userId, input.id),
    activitiesConfirm: (userId, input) =>
      confirmActivity(env, userId, input.id, input.planRevision),
    activitiesCancel: (userId, input) => cancelActivity(env, userId, input.id),
    activitiesRemoveMember: (userId, input) =>
      removeActivityMember(env, userId, input.id, input.userId),
    locationsList: (input: LocationsListInput) => locationsList(env, input),
    locationsGet: (id) => locationsGet(env, id),
  };
  const response = await fetchRequestHandler({
    endpoint: "/v1/trpc",
    req: request,
    router: appRouter,
    createContext: () => context,
    responseMeta: ({ errors }) => trpcResponseMeta({ ctx: context, errors }),
  });
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Request-Id", requestId);
  if (authentication.refreshCookie !== undefined) {
    headers.append("Set-Cookie", authentication.refreshCookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
