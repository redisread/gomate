import type { Context } from "hono";

export type ErrorCode =
  | "validation_failed"
  | "unauthenticated"
  | "account_inactive"
  | "forbidden"
  | "origin_not_allowed"
  | "not_found"
  | "rate_limited"
  | "payload_too_large"
  | "internal_error"
  | "city_not_open"
  | "invalid_credentials"
  | "email_taken"
  | "request_key_conflict"
  | "location_not_available"
  | "invalid_schedule"
  | "unknown_tag"
  | "plan_changed"
  | "activity_full"
  | "recruitment_closed"
  | "activity_started"
  | "activity_cancelled"
  | "activity_terminal"
  | "activity_locked"
  | "capacity_below_going"
  | "host_cannot_join"
  | "removed_cannot_rejoin"
  | "member_not_active"
  | "activity_not_leaveable"
  | "location_not_published"
  | "dm_request_required"
  | "group_read_only"
  | "blocked"
  | "awaiting_reply"
  | "cannot_ask_self"
  | "op_key_conflict"
  | "stale_membership"
  | "message_not_readable"
  | "already_reported"
  | "not_notice_recipient"
  | "location_referenced"
  | "tag_referenced"
  | "tag_exists"
  | "region_not_ready"
  | "location_not_draft";

export const PROBLEM_STATUS: Record<ErrorCode, number> = {
  validation_failed: 400,
  unauthenticated: 401,
  account_inactive: 403,
  forbidden: 403,
  origin_not_allowed: 403,
  not_found: 404,
  rate_limited: 429,
  payload_too_large: 413,
  internal_error: 500,
  city_not_open: 404,
  invalid_credentials: 400,
  email_taken: 409,
  request_key_conflict: 409,
  location_not_available: 409,
  invalid_schedule: 400,
  unknown_tag: 400,
  plan_changed: 409,
  activity_full: 409,
  recruitment_closed: 409,
  activity_started: 409,
  activity_cancelled: 409,
  activity_terminal: 409,
  activity_locked: 409,
  capacity_below_going: 409,
  host_cannot_join: 409,
  removed_cannot_rejoin: 403,
  member_not_active: 409,
  activity_not_leaveable: 409,
  location_not_published: 409,
  dm_request_required: 409,
  group_read_only: 409,
  blocked: 403,
  awaiting_reply: 409,
  cannot_ask_self: 409,
  op_key_conflict: 409,
  stale_membership: 409,
  message_not_readable: 404,
  already_reported: 409,
  not_notice_recipient: 404,
  location_referenced: 409,
  tag_referenced: 409,
  tag_exists: 409,
  region_not_ready: 409,
  location_not_draft: 409,
};

const PROBLEM_TITLE: Record<ErrorCode, string> = {
  validation_failed: "Validation failed",
  unauthenticated: "Authentication required",
  account_inactive: "Account is not active",
  forbidden: "Forbidden",
  origin_not_allowed: "Origin not allowed",
  not_found: "Not found",
  rate_limited: "Too many requests",
  payload_too_large: "Payload too large",
  internal_error: "Internal error",
  city_not_open: "City is not open",
  invalid_credentials: "Invalid email or password",
  email_taken: "Email is already registered",
  request_key_conflict: "Request key conflicts with a different payload",
  location_not_available: "Location is not available",
  invalid_schedule: "Invalid schedule",
  unknown_tag: "Unknown tag",
  plan_changed: "Activity plan changed",
  activity_full: "Activity is full",
  recruitment_closed: "Recruitment is closed",
  activity_started: "Activity has already started",
  activity_cancelled: "Activity is cancelled",
  activity_terminal: "Activity is in a terminal state",
  activity_locked: "Activity edits are locked",
  capacity_below_going: "Capacity is below current participants",
  host_cannot_join: "Host cannot join their own activity",
  removed_cannot_rejoin: "Removed member cannot rejoin",
  member_not_active: "Member is not active",
  activity_not_leaveable: "Activity is not leaveable",
  location_not_published: "Location is not published",
  dm_request_required: "Direct message must start with ask-host",
  group_read_only: "Group is read-only",
  blocked: "Direct messages are blocked",
  awaiting_reply: "Awaiting a reply to the first message",
  cannot_ask_self: "Cannot ask yourself",
  op_key_conflict: "Operation key conflicts with a different message",
  stale_membership: "Membership generation is stale",
  message_not_readable: "Message is not readable",
  already_reported: "Message already reported",
  not_notice_recipient: "Not a notice recipient",
  location_referenced: "Location is referenced by an activity",
  tag_referenced: "Tag is referenced",
  tag_exists: "Tag name already exists",
  region_not_ready: "Region is not ready to open",
  location_not_draft: "Location is not a draft",
};

export interface FieldError {
  path: string;
  code: string;
}

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly extra?: Record<string, unknown>;
  readonly errors?: FieldError[];
  readonly headers?: Record<string, string>;

  constructor(
    code: ErrorCode,
    options: {
      extra?: Record<string, unknown>;
      errors?: FieldError[];
      headers?: Record<string, string>;
    } = {},
  ) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = PROBLEM_STATUS[code];
    if (options.extra) this.extra = options.extra;
    if (options.errors) this.errors = options.errors;
    if (options.headers) this.headers = options.headers;
  }
}

export function problemBody(
  code: ErrorCode,
  requestId: string,
  options: { extra?: Record<string, unknown>; errors?: FieldError[] } = {},
) {
  return {
    type: `urn:gomate:problem:${code}`,
    title: PROBLEM_TITLE[code],
    status: PROBLEM_STATUS[code],
    code,
    request_id: requestId,
    ...(options.extra ?? {}),
    ...(options.errors ? { errors: options.errors } : {}),
  };
}

export function errorResponse(c: Context, error: ApiError): Response {
  const requestId = (c.get("requestId") as string | undefined) ?? "req_unknown";
  const headers: Record<string, string> = {
    "Content-Type": "application/problem+json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
    ...(error.headers ?? {}),
  };
  return new Response(JSON.stringify(problemBody(error.code, requestId, error)), {
    status: PROBLEM_STATUS[error.code],
    headers,
  });
}
