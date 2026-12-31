import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
  appRouter,
  trpcResponseMeta,
  type ActivitiesListInput,
  type ApiContractContext,
  type LocationsListInput,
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
