/** Use-case calls of the Phase 1 Web app; all go through `@gomate/api-client`. */

import { host, UrlScheme } from "nsh";
import {
  ApiError,
  apiFormRequest as sendFormRequest,
  createTrpcClient,
  trpcErrorToApiError,
  apiRequest as sendRequest,
  type ActivityList,
  type ActivityMemberList,
  type ApiRequestOptions,
  type ApiResponse,
  type CityList,
  type ConversationList,
  type LocationList,
  type MessageList,
  type MyActivityList,
  type NoticePage,
  type NoticeReadAllResult,
  type NoticeReadResult,
  type ReadState,
  type RemoveMemberResult,
  type TagList,
} from "@gomate/api-client";
import type { ActivitiesListInput, LocationsListInput } from "@gomate/api-contract";
import type {
  ActivityDetail,
  ActivityMember,
  ActivityPublic,
  Appearance,
  AskHostResult,
  City,
  Conversation,
  Gender,
  LocationPublic,
  Me,
  Message,
  Notice,
  Paged,
  Tag,
  Unread,
} from "../core/types";
import { appRuntime } from "./runtime";

let trpcClient: ReturnType<typeof createTrpcClient> | null = null;
let trpcClientOrigin = "";

function getTrpcClient(): ReturnType<typeof createTrpcClient> {
  const origin = apiOrigin();
  if (trpcClient === null || trpcClientOrigin !== origin) {
    trpcClientOrigin = origin;
    trpcClient = createTrpcClient({
      origin,
      getAccessToken: () => appRuntime()?.accessToken() ?? null,
    });
  }
  return trpcClient;
}

function isUnauthenticated(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 401 && error.code === "unauthenticated";
}

function isMissingTrpcProcedure(error: unknown): boolean {
  const mapped = error instanceof ApiError ? error : trpcErrorToApiError(error);
  return mapped !== null && (mapped.status === 404 || /^http_\d+$/u.test(mapped.code));
}

async function withRuntimeTrpcAuth<T>(send: () => Promise<T>): Promise<T> {
  const runtime = appRuntime();
  if (runtime === null) {
    try {
      return await send();
    } catch (error) {
      throw trpcErrorToApiError(error) ?? error;
    }
  }
  try {
    return await send();
  } catch (error) {
    const mapped = trpcErrorToApiError(error) ?? error;
    if (!isUnauthenticated(mapped)) throw mapped;
    let next: string | null = null;
    try {
      next = await runtime.refreshAccessToken();
    } catch {
      next = null;
    }
    if (next === null) {
      runtime.onUnauthorized();
      throw mapped;
    }
    try {
      return await send();
    } catch (retryError) {
      const retryMapped = trpcErrorToApiError(retryError) ?? retryError;
      if (isUnauthenticated(retryMapped)) runtime.onUnauthorized();
      throw retryMapped;
    }
  }
}

async function withTrpcReadFallback<T>(
  trpcRead: () => Promise<T>,
  restRead: () => Promise<T>,
): Promise<T> {
  try {
    return await withRuntimeTrpcAuth(trpcRead);
  } catch (error) {
    if (!isMissingTrpcProcedure(error)) throw error;
    return restRead();
  }
}

/**
 * Sends one API request. On the Web the page's own origin serves `/v1` and
 * the host-only session cookie rides along. With a native runtime
 * (`runtime.ts`) requests go to the API origin with the in-memory bearer
 * access token: a 401 `unauthenticated` rotates the refresh token once (a
 * single shared rotation for concurrent 401s) and retries the request; when
 * the rotation fails the runtime is told and the error propagates.
 */
async function withRuntimeAuth<T>(
  send: (accessToken: string | null) => Promise<ApiResponse<T>>,
): Promise<ApiResponse<T>> {
  const runtime = appRuntime();
  if (runtime === null) return send(null);
  const unauthenticated = (error: unknown): boolean =>
    error instanceof ApiError && error.status === 401 && error.code === "unauthenticated";
  try {
    return await send(runtime.accessToken());
  } catch (error) {
    if (!unauthenticated(error)) throw error;
    let next: string | null = null;
    try {
      next = await runtime.refreshAccessToken();
    } catch {
      next = null;
    }
    if (next === null) {
      runtime.onUnauthorized();
      throw error;
    }
    try {
      return await send(next);
    } catch (retryError) {
      if (unauthenticated(retryError)) runtime.onUnauthorized();
      throw retryError;
    }
  }
}

async function apiRequest<T>(path: string, options: ApiRequestOptions): Promise<ApiResponse<T>> {
  const runtime = appRuntime();
  return withRuntimeAuth((token) =>
    sendRequest<T>(
      path,
      runtime === null ? options : { ...options, origin: runtime.apiBase, accessToken: token },
    ),
  );
}

async function apiFormRequest<T>(path: string, form: FormData): Promise<ApiResponse<T>> {
  const runtime = appRuntime();
  const origin = runtime === null ? apiOrigin() : runtime.apiBase;
  return withRuntimeAuth((token) => sendFormRequest<T>(path, { origin, form, accessToken: token }));
}

/**
 * The Web host serves the app and `/v1` from one origin: the page's own.
 * Hosts without an address bar (headless tests, native shells) pass
 * `api_base` through `host.params`; a native runtime names the API origin.
 */
export function apiOrigin(): string {
  const runtime = appRuntime();
  if (runtime !== null) return runtime.apiBase;
  const address = UrlScheme.url();
  if (address !== null) {
    try {
      const parsed = new URL(address);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.origin;
    } catch {
      // Fall through to host params.
    }
  }
  const params = host.params as Record<string, unknown> | undefined;
  const base = params?.["api_base"];
  if (typeof base === "string" && base.length > 0) {
    try {
      return new URL(base).origin;
    } catch {
      // Fall through to the empty origin, which fails loudly in apiRequest.
    }
  }
  return "";
}

/** Public Web origin for links shared with other people (never the API origin). */
export function webOrigin(): string {
  const runtime = appRuntime();
  return runtime !== null ? runtime.webBase : apiOrigin();
}

/** Public link of an activity, used by the share dialog (§3.4). */
export function activityShareUrl(id: string): string {
  return `${webOrigin()}/activities/${encodeURIComponent(id)}`;
}

function withQuery(path: string, params: Record<string, string | null | undefined>): string {
  const query: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value.length === 0) continue;
    query.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return query.length === 0 ? path : `${path}?${query.join("&")}`;
}

export async function getCities(): Promise<City[]> {
  const data = await withTrpcReadFallback(
    () => getTrpcClient().catalog.cities.query(),
    async () => (await apiRequest<CityList>("/v1/cities", { origin: apiOrigin() })).data,
  );
  return Array.isArray(data?.items) ? data.items : [];
}

export async function getTags(): Promise<Tag[]> {
  const data = await withTrpcReadFallback(
    () => getTrpcClient().catalog.tags.query(),
    async () => (await apiRequest<TagList>("/v1/tags", { origin: apiOrigin() })).data,
  );
  return Array.isArray(data?.items) ? data.items : [];
}

export interface ActivityListParams {
  cityId?: string | null;
  locationId?: string | null;
  type?: string | null;
  tagIds?: string[];
  cursor?: string | null;
  limit?: number;
}

export async function listActivities(params: ActivityListParams): Promise<Paged<ActivityPublic>> {
  const input: ActivitiesListInput = {
    cityId: params.cityId ?? undefined,
    locationId: params.locationId ?? undefined,
    type: params.type as ActivitiesListInput["type"],
    tagIds: params.tagIds ?? [],
    limit: params.limit ?? 20,
    cursor: params.cursor ?? null,
  };
  const data = await withTrpcReadFallback(
    () => getTrpcClient().activities.list.query(input),
    async () => {
      const path = withQuery("/v1/activities", {
        city_id: params.cityId ?? null,
        location_id: params.locationId ?? null,
        type: params.type ?? null,
        tag_ids: params.tagIds && params.tagIds.length > 0 ? params.tagIds.join(",") : null,
        cursor: params.cursor ?? null,
        limit: params.limit !== undefined ? String(params.limit) : null,
      });
      return (await apiRequest<ActivityList>(path, { origin: apiOrigin() })).data;
    },
  );
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor: data?.next_cursor ?? null,
  };
}

export interface LocationListParams {
  cityId: string;
  q?: string | null;
  type?: string | null;
  tagIds?: string[];
  hasOpen?: boolean;
  cursor?: string | null;
  limit?: number;
}

export async function listLocations(params: LocationListParams): Promise<Paged<LocationPublic>> {
  const input: LocationsListInput = {
    cityId: params.cityId,
    q: params.q ?? undefined,
    type: params.type as LocationsListInput["type"],
    tagIds: params.tagIds ?? [],
    hasOpen: params.hasOpen ?? false,
    limit: params.limit ?? 20,
    cursor: params.cursor ?? null,
  };
  const data = await withTrpcReadFallback(
    () => getTrpcClient().locations.list.query(input),
    async () => {
      const path = withQuery("/v1/locations", {
        city_id: params.cityId,
        q: params.q && params.q.length > 0 ? params.q : null,
        type: params.type && params.type.length > 0 ? params.type : null,
        tag_ids: params.tagIds && params.tagIds.length > 0 ? params.tagIds.join(",") : null,
        has_open: params.hasOpen === true ? "1" : null,
        cursor: params.cursor ?? null,
        limit: params.limit !== undefined ? String(params.limit) : null,
      });
      return (await apiRequest<LocationList>(path, { origin: apiOrigin() })).data;
    },
  );
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor: data?.next_cursor ?? null,
  };
}

export async function getLocation(id: string): Promise<LocationPublic> {
  return withTrpcReadFallback(
    () => getTrpcClient().locations.get.query({ id }),
    async () =>
      (
        await apiRequest<LocationPublic>(`/v1/locations/${encodeURIComponent(id)}`, {
          origin: apiOrigin(),
        })
      ).data,
  );
}

export async function getActivity(id: string): Promise<ActivityDetail> {
  return withTrpcReadFallback(
    () => getTrpcClient().activities.get.query({ id }),
    async () =>
      (
        await apiRequest<ActivityDetail>(`/v1/activities/${encodeURIComponent(id)}`, {
          origin: apiOrigin(),
        })
      ).data,
  );
}

export async function getActivityMembers(id: string): Promise<ActivityMember[]> {
  const { data } = await apiRequest<ActivityMemberList>(
    `/v1/activities/${encodeURIComponent(id)}/members`,
    { origin: apiOrigin() },
  );
  return Array.isArray(data?.items) ? data.items : [];
}

export interface AuthUser {
  id?: string;
  email?: string | null;
  name?: string | null;
  nickname?: string | null;
}

export interface AuthResult {
  user?: AuthUser | null;
  token?: string | null;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  const { data } = await apiRequest<AuthResult>("/v1/auth/sign-in/email", {
    origin: apiOrigin(),
    method: "POST",
    body: { email, password },
  });
  return data && typeof data === "object" ? data : {};
}

export async function signUpWithEmail(email: string, password: string): Promise<AuthResult> {
  const { data } = await apiRequest<AuthResult>("/v1/auth/sign-up/email", {
    origin: apiOrigin(),
    method: "POST",
    body: { email, password, name: email.split("@")[0] || "GoMate" },
  });
  return data && typeof data === "object" ? data : {};
}

/** Better Auth session of the current Web cookie, or null when signed out. */
export interface WebSession {
  user: {
    id: string;
    email?: string | null;
    name?: string | null;
    nickname?: string | null;
    /** Better Auth's image field; `Me.avatar_url` mirrors it. */
    image?: string | null;
  };
}

export async function getWebSession(): Promise<WebSession | null> {
  const { data } = await apiRequest<WebSession | null>("/v1/auth/get-session", {
    origin: apiOrigin(),
  });
  return data && typeof data === "object" && data.user ? data : null;
}

export async function signOutWeb(): Promise<void> {
  await apiRequest<unknown>("/v1/auth/sign-out", {
    origin: apiOrigin(),
    method: "POST",
    body: {},
  });
}

export async function sendVerificationEmail(email: string): Promise<void> {
  await apiRequest<unknown>("/v1/auth/send-verification-email", {
    origin: apiOrigin(),
    method: "POST",
    body: { email },
  });
}

/** Native hosts: sends the verification email to the signed-in user (204). */
export async function sendVerificationEmailNative(): Promise<void> {
  await apiRequest<unknown>("/v1/me/verification-email", {
    origin: apiOrigin(),
    method: "POST",
    body: {},
  });
}

export async function joinActivity(id: string, planRevision: number): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>(
    `/v1/activities/${encodeURIComponent(id)}/join`,
    {
      origin: apiOrigin(),
      method: "POST",
      body: { plan_revision: planRevision },
    },
  );
  return data;
}

export async function leaveActivity(id: string): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>(
    `/v1/activities/${encodeURIComponent(id)}/leave`,
    { origin: apiOrigin(), method: "POST", body: {} },
  );
  return data;
}

export async function confirmActivity(id: string, planRevision: number): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>(
    `/v1/activities/${encodeURIComponent(id)}/confirm`,
    { origin: apiOrigin(), method: "POST", body: { plan_revision: planRevision } },
  );
  return data;
}

export async function cancelActivity(id: string): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>(
    `/v1/activities/${encodeURIComponent(id)}/cancel`,
    { origin: apiOrigin(), method: "POST", body: {} },
  );
  return data;
}

export async function removeActivityMember(
  id: string,
  userId: string,
): Promise<{ removed: boolean; user_id: string }> {
  const { data } = await apiRequest<Partial<RemoveMemberResult>>(
    `/v1/activities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}/remove`,
    { origin: apiOrigin(), method: "POST", body: {} },
  );
  return { removed: data?.removed === true, user_id: data?.user_id ?? userId };
}

/** Contract §3.2 publish payload; `request_key` makes retries idempotent. */
export interface PublishActivityInput {
  request_key: string;
  title: string;
  description: string;
  primary_location_id: string;
  type: string;
  tag_ids: string[];
  starts_at: string;
  ends_at: string;
  capacity: number;
  is_multi_stop: boolean;
}

export async function publishActivity(input: PublishActivityInput): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>("/v1/activities", {
    origin: apiOrigin(),
    method: "POST",
    body: input,
  });
  return data;
}

/** Contract §3.2 edit payload: only supplied fields change. */
export interface PatchActivityInput {
  plan_revision: number;
  title?: string;
  description?: string;
  type?: string;
  tag_ids?: string[];
  capacity?: number;
  is_multi_stop?: boolean;
  starts_at?: string;
  ends_at?: string;
  primary_location_id?: string;
}

export async function patchActivity(
  id: string,
  input: PatchActivityInput,
): Promise<ActivityDetail> {
  const { data } = await apiRequest<ActivityDetail>(`/v1/activities/${encodeURIComponent(id)}`, {
    origin: apiOrigin(),
    method: "PATCH",
    body: input,
  });
  return data;
}

export interface MyActivitiesParams {
  role?: "joined" | "hosted" | null;
  when?: "upcoming" | "past" | null;
  cursor?: string | null;
  limit?: number;
}

export async function listMyActivities(params: MyActivitiesParams): Promise<Paged<ActivityDetail>> {
  const path = withQuery("/v1/me/activities", {
    role: params.role ?? null,
    when: params.when ?? null,
    cursor: params.cursor ?? null,
    limit: params.limit !== undefined ? String(params.limit) : null,
  });
  const { data } = await apiRequest<MyActivityList>(path, { origin: apiOrigin() });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor:
      typeof data?.next_cursor === "string" && data.next_cursor.length > 0
        ? data.next_cursor
        : null,
  };
}

export async function getMe(): Promise<Me> {
  return withTrpcReadFallback(
    () => getTrpcClient().me.get.query(),
    async () => (await apiRequest<Me>("/v1/me", { origin: apiOrigin() })).data,
  );
}

export interface PatchMeInput {
  nickname?: string;
  bio?: string | null;
  gender?: Gender | null;
  appearance?: Appearance;
}

export async function patchMe(input: PatchMeInput): Promise<Me> {
  const { data } = await apiRequest<Me>("/v1/me", {
    origin: apiOrigin(),
    method: "PATCH",
    body: input,
  });
  return data;
}

/** Uploads a validated, re-encoded avatar image (multipart `file` field). */
export async function uploadAvatar(file: Blob, fileName: string): Promise<Me> {
  const form = new FormData();
  form.append("file", file, fileName);
  const { data } = await apiFormRequest<Me>("/v1/me/avatar", form);
  return data;
}

/** Clears the custom avatar and returns the default-avatar `Me`. */
export async function deleteMyAvatar(): Promise<Me> {
  const { data } = await apiRequest<Me>("/v1/me/avatar", {
    origin: apiOrigin(),
    method: "DELETE",
  });
  return data;
}

/** Saves a client-generated Doodles avatar seed and returns the updated `Me`. */
export async function saveGeneratedAvatar(seed: string): Promise<Me> {
  const { data } = await apiRequest<Me>("/v1/me/avatar/generated", {
    origin: apiOrigin(),
    method: "POST",
    body: { seed },
  });
  return data;
}

/** Phase 2 §4–§5: messaging and formal notices. */

export async function getUnread(): Promise<Unread> {
  const { data } = await apiRequest<Unread>("/v1/me/unread", { origin: apiOrigin() });
  return {
    total: Number(data?.total ?? 0),
    direct: Number(data?.direct ?? 0),
    activity_group: Number(data?.activity_group ?? 0),
    notices: Number(data?.notices ?? 0),
  };
}

export interface ConversationListParams {
  cursor?: string | null;
  limit?: number;
  /** Only conversations with `updated_at >= updated_since` (#82). */
  updated_since?: string | null;
}

export interface ConversationListPage extends Paged<Conversation> {
  /** Server watermark of this query (pinned across its cursor pages). */
  synced_at: string | null;
}

export async function listConversations(
  params: ConversationListParams = {},
): Promise<ConversationListPage> {
  const path = withQuery("/v1/conversations", {
    cursor: params.cursor ?? null,
    limit: params.limit !== undefined ? String(params.limit) : null,
    updated_since: params.updated_since ?? null,
  });
  const { data } = await apiRequest<ConversationList>(path, { origin: apiOrigin() });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor:
      typeof data?.next_cursor === "string" && data.next_cursor.length > 0
        ? data.next_cursor
        : null,
    synced_at:
      typeof data?.synced_at === "string" && data.synced_at.length > 0 ? data.synced_at : null,
  };
}

export async function getConversation(id: string): Promise<Conversation> {
  const { data } = await apiRequest<Conversation>(`/v1/conversations/${encodeURIComponent(id)}`, {
    origin: apiOrigin(),
  });
  return data;
}

export async function updateConversationAnnouncement(
  id: string,
  body: string | null,
): Promise<Conversation> {
  const { data } = await apiRequest<Conversation>(
    `/v1/conversations/${encodeURIComponent(id)}/announcement`,
    { origin: apiOrigin(), method: "PUT", body: { body } },
  );
  return data;
}

export async function markConversationRead(
  id: string,
  lastReadMessageId: string,
  joinNo?: number | null,
): Promise<{ last_read_message_id: string | null; unread_count: number }> {
  const body: Record<string, unknown> = { last_read_message_id: lastReadMessageId };
  if (joinNo !== undefined && joinNo !== null) body.join_no = joinNo;
  const { data } = await apiRequest<Partial<ReadState>>(
    `/v1/conversations/${encodeURIComponent(id)}/read`,
    {
      origin: apiOrigin(),
      method: "POST",
      body,
    },
  );
  return {
    last_read_message_id: data?.last_read_message_id ?? null,
    unread_count: Number(data?.unread_count ?? 0),
  };
}

export interface MessagePageParams {
  limit?: number;
  before?: string | null;
  after?: string | null;
}

export async function listMessages(
  conversationId: string,
  params: MessagePageParams = {},
): Promise<Paged<Message>> {
  const path = withQuery(`/v1/conversations/${encodeURIComponent(conversationId)}/messages`, {
    limit: params.limit !== undefined ? String(params.limit) : null,
    before: params.before ?? null,
    after: params.after ?? null,
  });
  const { data } = await apiRequest<MessageList>(path, { origin: apiOrigin() });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor:
      typeof data?.next_cursor === "string" && data.next_cursor.length > 0
        ? data.next_cursor
        : null,
  };
}

export interface SendMessageInput {
  op_key: string;
  body: string;
  context_activity_id?: string | null;
}

export async function sendMessage(
  conversationId: string,
  input: SendMessageInput,
): Promise<{ message: Message; replayed: boolean }> {
  const { data, status } = await apiRequest<Message>(
    `/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      origin: apiOrigin(),
      method: "POST",
      body: {
        op_key: input.op_key,
        body: input.body,
        context_activity_id: input.context_activity_id ?? null,
      },
    },
  );
  return { message: data, replayed: status === 200 };
}

export async function askHost(
  activityId: string,
  opKey: string,
  body: string,
): Promise<AskHostResult> {
  const { data } = await apiRequest<AskHostResult>(
    `/v1/activities/${encodeURIComponent(activityId)}/ask-host`,
    { origin: apiOrigin(), method: "POST", body: { op_key: opKey, body } },
  );
  return data;
}

export async function unblockUser(userId: string): Promise<void> {
  await apiRequest<unknown>(`/v1/me/blocks/${encodeURIComponent(userId)}`, {
    origin: apiOrigin(),
    method: "DELETE",
  });
}

export interface NoticeListParams {
  cursor?: string | null;
  limit?: number;
}

export async function listNotices(params: NoticeListParams = {}): Promise<NoticePage> {
  const path = withQuery("/v1/notices", {
    cursor: params.cursor ?? null,
    limit: params.limit !== undefined ? String(params.limit) : null,
  });
  const { data } = await apiRequest<NoticePage>(path, { origin: apiOrigin() });
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    next_cursor:
      typeof data?.next_cursor === "string" && data.next_cursor.length > 0
        ? data.next_cursor
        : null,
    unread_count: Number(data?.unread_count ?? 0),
  };
}

export async function getNotice(id: string): Promise<Notice> {
  const { data } = await apiRequest<Notice>(`/v1/notices/${encodeURIComponent(id)}`, {
    origin: apiOrigin(),
  });
  return data;
}

export async function markNoticeRead(id: string): Promise<{ id: string; read_at: string | null }> {
  const { data } = await apiRequest<Partial<NoticeReadResult>>(
    `/v1/notices/${encodeURIComponent(id)}/read`,
    { origin: apiOrigin(), method: "POST", body: {} },
  );
  return { id: data?.id ?? id, read_at: data?.read_at ?? null };
}

export async function markAllNoticesRead(): Promise<number> {
  const { data } = await apiRequest<NoticeReadAllResult>("/v1/notices/read-all", {
    origin: apiOrigin(),
    method: "POST",
    body: {},
  });
  return Number(data?.updated ?? 0);
}

export async function verifyEmailToken(token: string): Promise<void> {
  const path = withQuery("/v1/auth/verify-email", { token });
  await apiRequest<unknown>(path, { origin: apiOrigin() });
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
  await apiRequest<unknown>("/v1/auth/reset-password", {
    origin: apiOrigin(),
    method: "POST",
    body: { token, newPassword },
  });
}
