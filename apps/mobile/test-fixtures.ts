import { open, type OpenOptions, type StubRequest, type StubResponse } from "nsh/test";

export const OFF_CAMPAIGN_NOW = Date.parse("2026-06-01T04:00:00.000Z");

export type MobileNetwork = Exclude<NonNullable<OpenOptions["network"]>, "live">;

function match(network: MobileNetwork, method: string, url: string): unknown {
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

function inputFromRequest(request: StubRequest, url: URL): Record<string, unknown> {
  const encoded = url.searchParams.get("input");
  const raw = encoded ?? (request.method === "POST" ? request.body : null);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const entry = parsed["0"];
    if (entry && typeof entry === "object" && "json" in entry) {
      return ((entry as { json?: unknown }).json ?? {}) as Record<string, unknown>;
    }
    return (entry ?? parsed) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function queryPath(path: string, pairs: [string, unknown][]): string {
  const query = new URLSearchParams();
  for (const [key, value] of pairs) {
    if (typeof value === "string" && value.length > 0) query.set(key, value);
    else if (typeof value === "number") query.set(key, String(value));
    else if (value === true) query.set(key, "1");
  }
  const suffix = query.toString();
  return suffix.length > 0 ? `${path}?${suffix}` : path;
}

function activityPath(procedure: string, input: Record<string, unknown>): string {
  const id = encodeURIComponent(String(input.id ?? ""));
  if (procedure === "activities.get" || procedure === "activities.members") {
    return `/v1/activities/${id}${procedure.endsWith("members") ? "/members" : ""}`;
  }
  if (procedure === "activities.patch") return `/v1/activities/${id}`;
  if (procedure === "activities.publish") return "/v1/activities";
  if (procedure === "activities.myList") {
    return queryPath("/v1/me/activities", [
      ["role", input.role],
      ["when", input.when],
      ["cursor", input.cursor],
      ["limit", input.limit],
    ]);
  }
  if (procedure === "activities.removeMember") {
    return `/v1/activities/${id}/members/${encodeURIComponent(String(input.userId ?? ""))}/remove`;
  }
  if (
    procedure === "activities.join" ||
    procedure === "activities.leave" ||
    procedure === "activities.confirm" ||
    procedure === "activities.cancel"
  ) {
    return `/v1/activities/${id}/${procedure.split(".")[1]}`;
  }
  return queryPath("/v1/activities", [
    ["city_id", input.cityId],
    ["location_id", input.locationId],
    ["type", input.type],
    ["tag_ids", Array.isArray(input.tagIds) ? input.tagIds.join(",") : undefined],
    ["cursor", input.cursor],
    ["limit", input.limit],
  ]);
}

function procedurePath(procedure: string, input: Record<string, unknown>): string {
  if (procedure === "catalog.cities") return "/v1/cities";
  if (procedure === "catalog.tags") return "/v1/tags";
  if (procedure === "me.get") return "/v1/me";
  if (procedure === "me.patch") return "/v1/me";
  if (procedure === "me.deleteAvatar") return "/v1/me/avatar";
  if (procedure === "me.saveGeneratedAvatar") return "/v1/me/avatar/generated";
  if (procedure === "me.sendVerificationEmail") return "/v1/me/verification-email";
  if (procedure === "me.unread") return "/v1/me/unread";
  if (procedure === "me.listBlocks") return "/v1/me/blocks";
  if (procedure === "me.blockUser" || procedure === "me.unblockUser") {
    return `/v1/me/blocks/${encodeURIComponent(String(input.userId ?? ""))}`;
  }
  if (procedure.startsWith("activities.")) return activityPath(procedure, input);
  if (procedure === "locations.get")
    return `/v1/locations/${encodeURIComponent(String(input.id ?? ""))}`;
  if (procedure === "locations.list") {
    return queryPath("/v1/locations", [
      ["city_id", input.cityId],
      ["q", input.q],
      ["type", input.type],
      ["tag_ids", Array.isArray(input.tagIds) ? input.tagIds.join(",") : undefined],
      ["has_open", input.hasOpen],
      ["cursor", input.cursor],
      ["limit", input.limit],
    ]);
  }
  if (procedure === "conversations.list") {
    return queryPath("/v1/conversations", [
      ["cursor", input.cursor],
      ["limit", input.limit],
      ["updated_since", input.updatedSince],
    ]);
  }
  if (procedure === "conversations.get")
    return `/v1/conversations/${encodeURIComponent(String(input.id ?? ""))}`;
  if (procedure === "conversations.updateAnnouncement")
    return `/v1/conversations/${encodeURIComponent(String(input.id ?? ""))}/announcement`;
  if (procedure === "conversations.markRead")
    return `/v1/conversations/${encodeURIComponent(String(input.id ?? ""))}/read`;
  if (procedure === "conversations.listMessages") {
    return queryPath(
      `/v1/conversations/${encodeURIComponent(String(input.conversationId ?? ""))}/messages`,
      [
        ["limit", input.limit],
        ["before", input.before],
        ["after", input.after],
      ],
    );
  }
  if (procedure === "conversations.sendMessage")
    return `/v1/conversations/${encodeURIComponent(String(input.conversationId ?? ""))}/messages`;
  if (procedure === "conversations.askHost")
    return `/v1/activities/${encodeURIComponent(String(input.activityId ?? ""))}/ask-host`;
  if (procedure === "messages.report")
    return `/v1/messages/${encodeURIComponent(String(input.messageId ?? ""))}/report`;
  if (procedure === "notices.list")
    return queryPath("/v1/notices", [
      ["cursor", input.cursor],
      ["limit", input.limit],
    ]);
  if (procedure === "notices.get" || procedure === "notices.markRead")
    return `/v1/notices/${encodeURIComponent(String(input.id ?? ""))}${procedure.endsWith("markRead") ? "/read" : ""}`;
  if (procedure === "notices.markAllRead") return "/v1/notices/read-all";
  return "/v1/not-found";
}

function methodFor(procedure: string): string {
  if (procedure === "activities.patch" || procedure === "me.patch") return "PATCH";
  if (procedure === "me.deleteAvatar" || procedure === "me.unblockUser") return "DELETE";
  if (procedure === "conversations.updateAnnouncement") return "PUT";
  if (
    procedure.startsWith("activities.") &&
    !["activities.get", "activities.members", "activities.myList", "activities.list"].includes(
      procedure,
    )
  )
    return "POST";
  if (
    procedure.startsWith("conversations.") &&
    !["conversations.list", "conversations.get", "conversations.listMessages"].includes(procedure)
  )
    return "POST";
  if (
    procedure === "messages.report" ||
    procedure === "notices.markRead" ||
    procedure === "notices.markAllRead"
  )
    return "POST";
  if (["me.saveGeneratedAvatar", "me.sendVerificationEmail", "me.blockUser"].includes(procedure))
    return "POST";
  return "GET";
}

function restBody(procedure: string, input: Record<string, unknown>): unknown {
  if (procedure === "activities.publish")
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
  if (procedure === "activities.patch")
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
  if (procedure === "activities.join" || procedure === "activities.confirm")
    return { plan_revision: input.planRevision };
  if (procedure === "conversations.markRead")
    return {
      last_read_message_id: input.lastReadMessageId,
      ...(input.joinNo !== undefined ? { join_no: input.joinNo } : {}),
    };
  if (procedure === "conversations.sendMessage")
    return { op_key: input.opKey, body: input.body, context_activity_id: input.contextActivityId };
  if (procedure === "conversations.updateAnnouncement") return { body: input.body };
  if (procedure === "messages.report")
    return {
      message_reason: input.messageReason,
      ...(input.note !== undefined ? { note: input.note } : {}),
    };
  return input;
}

function networkResponse(value: unknown, request: StubRequest): Promise<StubResponse> {
  return Promise.resolve(
    typeof value === "function"
      ? (value as (r: StubRequest) => StubResponse)(request)
      : (value as StubResponse),
  );
}

function trpcNetwork(network: MobileNetwork): MobileNetwork {
  const handler = async (request: StubRequest): Promise<StubResponse> => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/v1/trpc/")) {
      const fixture = match(network, request.method, request.url);
      return fixture === undefined
        ? { status: 404, body: { code: "not_found" } }
        : networkResponse(fixture, request);
    }
    const procedures = (url.pathname.split("/v1/trpc/")[1] ?? "").split(",");
    const rawInput =
      url.searchParams.get("input") ?? (request.method === "POST" ? request.body : null);
    const entries = rawInput ? (JSON.parse(rawInput) as Record<string, unknown>) : {};
    const results: unknown[] = [];
    const responseHeaders: Record<string, string> = { "content-type": "application/json" };
    let maxDelay = 0;
    for (const [index, procedure] of procedures.entries()) {
      const entry = entries[String(index)] ?? (procedures.length === 1 ? entries : {});
      const input = (
        entry && typeof entry === "object" && "json" in entry
          ? (entry as { json?: unknown }).json
          : entry
      ) as Record<string, unknown>;
      const restUrl = new URL(procedurePath(procedure, input), request.url);
      const restMethod = methodFor(procedure);
      const fixture = match(network, restMethod, restUrl.toString());
      if (fixture === undefined) {
        results.push({
          error: {
            message: "not_found",
            code: -32004,
            data: { code: "not_found", httpStatus: 404 },
          },
        });
        continue;
      }
      const response = await networkResponse(fixture, {
        ...request,
        method: restMethod,
        url: restUrl.toString(),
        body: JSON.stringify(restBody(procedure, input)),
      });
      if (typeof response.delay === "number") maxDelay = Math.max(maxDelay, response.delay);
      if (response.error) return response;
      if ((response.status ?? 200) >= 400) {
        const retryAfter = response.headers?.["Retry-After"] ?? response.headers?.["retry-after"];
        if (retryAfter !== undefined) responseHeaders["retry-after"] = retryAfter;
        const problem = (response.body ?? {}) as {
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
      } else {
        results.push({ result: { data: response.body } });
      }
    }
    return {
      status: 200,
      headers: responseHeaders,
      body: results,
      ...(maxDelay > 0 ? { delay: maxDelay } : {}),
    };
  };
  return { ...network, "GET */v1/trpc/*?*": handler, "POST */v1/trpc/*?*": handler };
}

export interface TrpcCall {
  procedure: string;
  input: Record<string, unknown>;
  request: { method: string; url: string };
}

export function trpcCalls(app: { requests: () => StubRequest[] }, procedure?: string): TrpcCall[] {
  const calls: TrpcCall[] = [];
  for (const request of app.requests()) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/v1/trpc/")) continue;
    const procedures = (url.pathname.split("/v1/trpc/")[1] ?? "").split(",");
    const raw = url.searchParams.get("input") ?? (request.method === "POST" ? request.body : null);
    const entries = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    for (const [index, name] of procedures.entries()) {
      const entry = entries[String(index)] ?? (procedures.length === 1 ? entries : {});
      const input = (
        entry && typeof entry === "object" && "json" in entry
          ? (entry as { json?: unknown }).json
          : entry
      ) as Record<string, unknown>;
      if (procedure === undefined || procedure === name)
        calls.push({ procedure: name, input, request });
    }
  }
  return calls;
}

/** Keep ordinary mobile headless tests independent from real animation delays. */
export function openDeterministic(entry: string, options: OpenOptions = {}) {
  const network =
    options.network && options.network !== "live" ? trpcNetwork(options.network) : options.network;
  return open(entry, { ...options, network, clock: options.clock ?? { time: OFF_CAMPAIGN_NOW } });
}
