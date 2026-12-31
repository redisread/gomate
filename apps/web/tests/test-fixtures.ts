/** Shared fake-data builders for Web app tests. */

import { open, type OpenOptions, type StubRequest, type StubResponse } from "nsh/test";
import type { ActivityPublic, ActivityViewer, LocationPublic } from "@gomate/app/core";

export const ORIGIN = "https://gomate.test";
export const OFF_CAMPAIGN_NOW = Date.parse("2026-06-01T04:00:00.000Z");
export const TAG_1 = { id: "tag-1", name: "古建" };
export const TAG_2 = { id: "tag-2", name: "摄影" };
export const SESSION_U1 = { user: { id: "u-1", email: "linmo@example.com", nickname: "林默" } };
export const CITY_SZ = { id: "city-sz", name: "深圳" };
export const SESSION_USER = {
  id: "u-me",
  email: "linmo@example.com",
  name: "林默",
  nickname: "林默",
};

export type Net = Exclude<NonNullable<OpenOptions["network"]>, "live">;
export type Req = StubRequest;

export function makeActivity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return {
    id: "act-1",
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 5,
    going_count: 3,
    spots_left: 2,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "阿晴", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

export function makeViewer(overrides: Partial<ActivityViewer> = {}): ActivityViewer {
  return {
    role: "none",
    joined: false,
    membership: null,
    conversation_id: null,
    left_reason: null,
    can_join: true,
    can_leave: false,
    can_confirm: false,
    can_edit: false,
    can_cancel: false,
    can_remove_members: false,
    can_read_group: false,
    can_ask_host: false,
    can_view_members: false,
    ...overrides,
  };
}

export function makeLocation(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id: "loc-1",
    region_id: "region-1",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 2,
    ...overrides,
  };
}

export function makePlace(id: string, overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id,
    region_id: "region-1",
    name: `地点 ${id}`,
    description: `描述 ${id}`,
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 0,
    ...overrides,
  };
}

export function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code, ...extra },
  };
}

export function baseShell(
  overrides: Record<string, unknown> = {},
  options: { session?: unknown; cities?: unknown[]; tags?: unknown[] } = {},
) {
  return {
    "GET */v1/auth/get-session": { status: 200, body: options.session ?? null },
    "GET */v1/cities": {
      status: 200,
      body: { items: options.cities ?? [{ id: "city-sz", name: "深圳市" }] },
    },
    "GET */v1/tags": { status: 200, body: { items: options.tags ?? [TAG_1, TAG_2] } },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/conversations?*": {
      status: 200,
      body: { items: [], next_cursor: null, synced_at: "2026-06-01T04:00:00.000Z" },
    },
    "GET */v1/notices?*": {
      status: 200,
      body: { items: [], next_cursor: null, unread_count: 0 },
    },
    ...overrides,
  };
}

function networkResponse(value: unknown, request: Req): Promise<StubResponse> {
  return Promise.resolve(
    typeof value === "function" ? value(request) : value,
  ) as Promise<StubResponse>;
}

function networkMatch(network: Net, method: string, url: string): unknown {
  for (const [key, value] of Object.entries(network)) {
    const separator = key.indexOf(" ");
    const keyMethod = separator < 0 ? "GET" : key.slice(0, separator);
    const pattern = separator < 0 ? key : key.slice(separator + 1);
    if (keyMethod !== method) continue;
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replaceAll("*", ".*");
    if (new RegExp(`^${escaped}$`).test(url)) return value;
  }
  return undefined;
}

function trpcPath(procedure: string, input: Record<string, unknown>): string {
  if (procedure === "catalog.cities") return "/v1/cities";
  if (procedure === "catalog.tags") return "/v1/tags";
  if (procedure === "me.get") return "/v1/me";
  if (procedure === "activities.get" || procedure === "activities.members")
    return `/v1/activities/${encodeURIComponent(String(input.id))}${
      procedure === "activities.members" ? "/members" : ""
    }`;
  if (procedure === "locations.get") return `/v1/locations/${encodeURIComponent(String(input.id))}`;
  if (procedure === "activities.patch")
    return `/v1/activities/${encodeURIComponent(String(input.id))}`;
  if (
    procedure === "activities.join" ||
    procedure === "activities.leave" ||
    procedure === "activities.confirm" ||
    procedure === "activities.cancel"
  )
    return `/v1/activities/${encodeURIComponent(String(input.id))}/${procedure.split(".")[1]}`;
  if (procedure === "activities.removeMember")
    return `/v1/activities/${encodeURIComponent(String(input.id))}/members/${encodeURIComponent(String(input.userId))}/remove`;
  if (procedure === "activities.publish") return "/v1/activities";
  if (procedure === "activities.myList") {
    const query = new URLSearchParams();
    if (typeof input.role === "string") query.set("role", input.role);
    if (typeof input.when === "string") query.set("when", input.when);
    if (typeof input.cursor === "string") query.set("cursor", input.cursor);
    if (typeof input.limit === "number") query.set("limit", String(input.limit));
    const suffix = query.toString();
    return suffix.length > 0 ? `/v1/me/activities?${suffix}` : "/v1/me/activities";
  }
  if (procedure === "me.patch") return "/v1/me";
  if (procedure === "me.deleteAvatar") return "/v1/me/avatar";
  if (procedure === "me.saveGeneratedAvatar") return "/v1/me/avatar/generated";
  if (procedure === "me.sendVerificationEmail") return "/v1/me/verification-email";
  if (procedure === "me.unread") return "/v1/me/unread";
  if (procedure === "me.listBlocks" || procedure === "me.blockUser") return "/v1/me/blocks";
  if (procedure === "me.unblockUser")
    return `/v1/me/blocks/${encodeURIComponent(String(input.userId))}`;
  if (procedure === "conversations.get")
    return `/v1/conversations/${encodeURIComponent(String(input.id))}`;
  if (procedure === "conversations.updateAnnouncement")
    return `/v1/conversations/${encodeURIComponent(String(input.id))}/announcement`;
  if (procedure === "conversations.markRead")
    return `/v1/conversations/${encodeURIComponent(String(input.id))}/read`;
  if (procedure === "conversations.sendMessage" || procedure === "conversations.listMessages") {
    const query = new URLSearchParams();
    if (procedure === "conversations.listMessages") {
      if (typeof input.limit === "number") query.set("limit", String(input.limit));
      if (typeof input.before === "string" && input.before.length > 0)
        query.set("before", input.before);
      if (typeof input.after === "string" && input.after.length > 0)
        query.set("after", input.after);
    }
    const suffix = query.toString();
    return `/v1/conversations/${encodeURIComponent(String(input.conversationId))}/messages${suffix ? `?${suffix}` : ""}`;
  }
  if (procedure === "conversations.askHost")
    return `/v1/activities/${encodeURIComponent(String(input.activityId))}/ask-host`;
  if (procedure === "messages.report")
    return `/v1/messages/${encodeURIComponent(String(input.messageId))}/report`;
  if (procedure === "notices.get") return `/v1/notices/${encodeURIComponent(String(input.id))}`;
  if (procedure === "notices.markRead")
    return `/v1/notices/${encodeURIComponent(String(input.id))}/read`;
  if (procedure === "notices.markAllRead") return "/v1/notices/read-all";
  if (procedure === "conversations.list") {
    const query = new URLSearchParams();
    if (typeof input.cursor === "string" && input.cursor.length > 0)
      query.set("cursor", input.cursor);
    if (typeof input.limit === "number") query.set("limit", String(input.limit));
    if (typeof input.updatedSince === "string" && input.updatedSince.length > 0)
      query.set("updated_since", input.updatedSince);
    return `/v1/conversations${query.toString() ? `?${query}` : ""}`;
  }
  if (procedure === "notices.list") {
    const query = new URLSearchParams();
    if (typeof input.limit === "number") query.set("limit", String(input.limit));
    if (typeof input.cursor === "string" && input.cursor.length > 0)
      query.set("cursor", input.cursor);
    return `/v1/notices${query.toString() ? `?${query}` : ""}`;
  }
  const query = new URLSearchParams();
  for (const [key, value] of [
    ["city_id", input.cityId],
    ["location_id", input.locationId],
    ["q", input.q],
    ["type", input.type],
  ] as const) {
    if (typeof value === "string" && value.length > 0) query.set(key, value);
  }
  if (Array.isArray(input.tagIds) && input.tagIds.length > 0)
    query.set("tag_ids", input.tagIds.join(","));
  if (input.hasOpen === true) query.set("has_open", "1");
  if (typeof input.cursor === "string") query.set("cursor", input.cursor);
  if (typeof input.limit === "number") query.set("limit", String(input.limit));
  const path = procedure === "activities.list" ? "/v1/activities" : "/v1/locations";
  const suffix = query.toString();
  return suffix.length > 0 ? `${path}?${suffix}` : path;
}

export interface TrpcCall {
  procedure: string;
  input: Record<string, unknown>;
  request: { method: string; url: string };
}

export function trpcCalls(
  app: { requests: () => { method: string; url: string; body?: string | null }[] },
  procedure?: string,
): TrpcCall[] {
  const calls: TrpcCall[] = [];
  for (const request of app.requests()) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/v1/trpc/")) continue;
    const procedures = (url.pathname.split("/v1/trpc/")[1] ?? "").split(",");
    const encoded = url.searchParams.get("input");
    const rawInput = encoded ?? (request.method === "POST" ? request.body : null);
    const inputs = rawInput ? (JSON.parse(rawInput) as Record<string, { json?: unknown }>) : {};
    for (const [index, name] of procedures.entries()) {
      const entry = inputs[String(index)] ?? (procedures.length === 1 ? inputs : undefined);
      const input = (
        entry && typeof entry === "object" && "json" in entry ? entry.json : (entry ?? {})
      ) as Record<string, unknown>;
      if (procedure === undefined || procedure === name)
        calls.push({ procedure: name, input, request });
    }
  }
  return calls;
}

function trpcMethod(procedure: string): string {
  if (procedure === "conversations.updateAnnouncement") return "PUT";
  if (procedure === "me.patch") return "PATCH";
  if (procedure === "me.deleteAvatar" || procedure === "me.unblockUser") return "DELETE";
  return procedure === "activities.patch"
    ? "PATCH"
    : procedure === "activities.publish" ||
        procedure === "activities.join" ||
        procedure === "activities.leave" ||
        procedure === "activities.confirm" ||
        procedure === "activities.cancel" ||
        procedure === "activities.removeMember" ||
        procedure === "me.saveGeneratedAvatar" ||
        procedure === "me.sendVerificationEmail" ||
        procedure === "me.blockUser" ||
        procedure === "conversations.markRead" ||
        procedure === "conversations.sendMessage" ||
        procedure === "conversations.askHost" ||
        procedure === "messages.report" ||
        procedure === "notices.markRead" ||
        procedure === "notices.markAllRead"
      ? "POST"
      : "GET";
}

function trpcRestBody(procedure: string, input: Record<string, unknown>): unknown {
  if (procedure === "activities.publish") {
    return {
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
    };
  }
  if (procedure === "activities.patch") {
    return {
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
    };
  }
  if (procedure === "activities.join" || procedure === "activities.confirm") {
    return { plan_revision: input.planRevision };
  }
  if (procedure.startsWith("activities.")) return {};
  if (procedure === "conversations.updateAnnouncement") return { body: input.body };
  if (procedure === "me.blockUser") return { user_id: input.userId };
  if (procedure === "conversations.markRead")
    return { last_read_message_id: input.lastReadMessageId, join_no: input.joinNo };
  if (procedure === "conversations.sendMessage")
    return { op_key: input.opKey, body: input.body, context_activity_id: input.contextActivityId };
  if (procedure === "conversations.askHost") return { op_key: input.opKey, body: input.body };
  if (procedure === "messages.report")
    return { message_reason: input.messageReason, note: input.note };
  return input;
}

function trpcNetwork(network: Net): Net {
  const handler = async (request: Req) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/v1/trpc/")) {
      const fixture = networkMatch(network, request.method, request.url);
      if (fixture === undefined) return { status: 404, body: { code: "not_found" } };
      return networkResponse(fixture, request);
    }
    const encoded = url.searchParams.get("input");
    const procedures = (url.pathname.split("/v1/trpc/")[1] ?? "").split(",");
    const rawInput = encoded ?? (request.method === "POST" ? request.body : null);
    const inputs = rawInput ? (JSON.parse(rawInput) as Record<string, { json?: unknown }>) : {};
    const results: unknown[] = [];
    let maxDelay = 0;
    for (const [index, procedure] of procedures.entries()) {
      const inputEntry = inputs[String(index)] ?? (procedures.length === 1 ? inputs : undefined);
      const input = (
        inputEntry && typeof inputEntry === "object" && "json" in inputEntry
          ? inputEntry.json
          : (inputEntry ?? {})
      ) as Record<string, unknown>;
      const restUrl = new URL(trpcPath(procedure, input), request.url);
      const restMethod = trpcMethod(procedure);
      const fixture =
        networkMatch(network, restMethod, restUrl.toString()) ??
        networkMatch(network, "GET", restUrl.toString());
      if (fixture === undefined) {
        if (procedure === "me.get") {
          const sessionUrl = new URL("/v1/auth/get-session", request.url).toString();
          const sessionFixture = networkMatch(network, "GET", sessionUrl);
          if (sessionFixture !== undefined) {
            const sessionResponse = (await networkResponse(sessionFixture, {
              ...request,
              url: sessionUrl,
            })) as { body?: { user?: Record<string, unknown> } | null; delay?: number };
            if (typeof sessionResponse.delay === "number")
              maxDelay = Math.max(maxDelay, sessionResponse.delay);
            const user = sessionResponse.body?.user;
            results.push({
              result: {
                data: {
                  user_id: user?.id ?? "u-me",
                  name: user?.name ?? "林默",
                  nickname: user?.nickname ?? null,
                  email: user?.email ?? "linmo@example.com",
                  email_verified: true,
                  avatar_url: user?.image ?? null,
                  bio: null,
                  gender: null,
                  role: "user",
                  status: "active",
                  appearance: { theme: "warm", mode: "system", festive_decorations: true },
                  created_at: "2026-12-19T08:00:00.000Z",
                },
              },
            });
            continue;
          }
        }
        if (procedure === "activities.list" || procedure === "locations.list") {
          results.push({ result: { data: { items: [], next_cursor: null } } });
          continue;
        }
        if (procedure === "conversations.markRead") {
          results.push({
            result: { data: { last_read_message_id: input.lastReadMessageId, unread_count: 0 } },
          });
          continue;
        }
        results.push({
          error: {
            message: "not_found",
            code: -32004,
            data: { code: "not_found", httpStatus: 404, requestId: "req_fixture_not_found" },
          },
        });
        continue;
      }
      const response = (await networkResponse(fixture, {
        ...request,
        method: restMethod,
        url: restUrl.toString(),
        body: JSON.stringify(trpcRestBody(procedure, input)),
      })) as {
        status?: number;
        headers?: Record<string, string>;
        body?: unknown;
        error?: string;
        delay?: number;
      };
      if (typeof response.delay === "number") maxDelay = Math.max(maxDelay, response.delay);
      if (response.error) return response;
      if ((response.status ?? 200) >= 400) {
        const problem = response.body as {
          code?: string;
          status?: number;
          request_id?: string;
          errors?: unknown;
        };
        results.push({
          error: {
            message: problem.code ?? "request_failed",
            code: -32004,
            data: {
              code: problem.code ?? `http_${response.status}`,
              httpStatus: problem.status ?? response.status ?? 500,
              requestId: problem.request_id ?? "req_fixture_error",
              ...(problem.errors ? { errors: problem.errors } : {}),
            },
          },
        });
        continue;
      }
      const responseData =
        procedure === "conversations.sendMessage"
          ? { message: response.body, replayed: (response.status ?? 200) === 200 }
          : response.body;
      results.push({ result: { data: responseData } });
    }
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: results,
      ...(maxDelay > 0 ? { delay: maxDelay } : {}),
    };
  };
  return { ...network, "GET */v1/trpc/*?*": handler, "POST */v1/trpc/*?*": handler };
}

/**
 * Keep ordinary headless tests independent from real-world animation delays.
 * Tests that need a different date or an advancing clock pass an explicit clock.
 */
export function openDeterministic(entry: string, options: OpenOptions = {}) {
  const wrappedNetwork =
    options.network && options.network !== "live" ? trpcNetwork(options.network) : options.network;
  return open(entry, {
    ...options,
    network: wrappedNetwork,
    clock: options.clock ?? { time: OFF_CAMPAIGN_NOW },
  });
}

export function openTestApp(
  start: string,
  network: Net,
  params: Record<string, unknown> = {},
  options: {
    width?: number;
    height?: number;
    platform?: "web" | "ios";
    manualClock?: boolean;
    handlers?: Record<string, unknown | ((data: unknown) => unknown)>;
  } = {},
) {
  return open("./app-test-entry.tsx", {
    platform: options.platform ?? "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: {
      params: { api_base: ORIGIN, start, ...params },
      ...(options.handlers === undefined ? {} : { handlers: options.handlers }),
    },
    network: trpcNetwork(network),
    clock: options.manualClock ? {} : { time: OFF_CAMPAIGN_NOW },
  });
}

export function appearanceProfile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "u-me",
    name: "linmo",
    nickname: "林默",
    email: "linmo@example.com",
    email_verified: true,
    avatar_url: null,
    bio: "周末爱逛老城区，喜欢拍照和速写。",
    gender: null,
    role: "member",
    status: "active",
    created_at: "2026-12-19T08:00:00.000Z",
    appearance: { theme: "warm", mode: "system", festive_decorations: true },
    ...overrides,
  };
}

export const LOCATIONS: LocationPublic[] = [
  {
    id: "loc-1",
    region_id: "region-sz",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk", "food_and_drink"],
    tags: [],
    images: [],
    open_activity_count: 2,
  },
  {
    id: "loc-2",
    region_id: "region-sz",
    name: "深圳湾公园",
    description: "沿着海滨栈道走到红树林。",
    address: "深圳市南山区滨海大道",
    suitable_activity_types: ["hiking"],
    tags: [],
    images: [],
    open_activity_count: 1,
  },
];

export const ACTIVITIES: ActivityPublic[] = [
  makeActivity(),
  makeActivity({
    id: "act-2",
    title: "深圳湾日落骑行",
    description: "沿着海边骑到红树林，看日落再回程。",
    type: "hiking",
    primary_location: {
      id: "loc-2",
      name: "深圳湾公园",
      address: "深圳市南山区滨海大道",
      cover_image: null,
    },
    going_count: 2,
    spots_left: 4,
    host: { nickname: "阿墨", avatar_url: null },
  }),
];
