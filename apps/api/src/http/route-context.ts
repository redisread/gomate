import type { Context } from "hono";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { verifyCookieSession, verifyOpaqueAccessToken, type SessionUser } from "../auth";
import type { AppVariables, Env } from "../env";
import type { MailAdapter } from "../mail";
import { ApiError } from "./problem";
import { ErrorResponseSchema } from "./schemas";
import { z } from "@hono/zod-openapi";

export type EntryMode = "public" | "web";
export type AppEnv = { Bindings: Env; Variables: AppVariables };
export type AppContext = Context<AppEnv>;
export type RouteApp = OpenAPIHono<AppEnv>;

export interface AppDeps {
  /** Test-only identity mail override. Production resolves Resend from env. */
  mailAdapter?: MailAdapter | null;
}

export const jsonResponse = (schema: z.ZodType, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

export const problemResponse = (description: string) => ({
  content: { "application/problem+json": { schema: ErrorResponseSchema } },
  description,
});

export const svgResponse = (description: string) => ({
  content: { "image/svg+xml": { schema: z.string() } },
  description,
});

export interface AuthenticationResult {
  user: SessionUser | null;
  sessionId: string | null;
  refreshCookie?: string | undefined;
  reason?: "unauthenticated" | "account_inactive" | undefined;
}

export async function authenticateRequest(
  request: Request,
  env: Env,
  mode: EntryMode,
): Promise<AuthenticationResult> {
  if (mode === "public") {
    const header = request.headers.get("authorization");
    if (!header) return { user: null, sessionId: null, reason: "unauthenticated" };
    const match = /^Bearer\s+(.+)$/iu.exec(header.trim());
    if (!match?.[1]) return { user: null, sessionId: null, reason: "unauthenticated" };
    const result = await verifyOpaqueAccessToken(env, match[1]);
    return { user: result.user, sessionId: result.user ? "opaque" : null, reason: result.reason };
  }
  const result = await verifyCookieSession(env, request.headers.get("cookie") ?? undefined);
  return {
    user: result.user,
    sessionId: result.sessionId,
    refreshCookie: result.refreshCookie,
    reason: result.reason,
  };
}

async function authenticate(c: AppContext, mode: EntryMode): Promise<AuthenticationResult> {
  const result = await authenticateRequest(c.req.raw, c.env, mode);
  if (result.refreshCookie !== undefined) {
    c.header("set-cookie", result.refreshCookie, { append: true });
  }
  return result;
}

export function requireAuth(mode: EntryMode) {
  return async (c: AppContext, next: () => Promise<void>) => {
    const result = await authenticate(c, mode);
    if (!result.user) {
      throw new ApiError(
        result.reason === "account_inactive" ? "account_inactive" : "unauthenticated",
      );
    }
    c.set("userId", result.user.id);
    c.set("sessionId", result.sessionId);
    c.set("actor", result.user);
    await next();
  };
}

export function optionalAuth(mode: EntryMode) {
  return async (c: AppContext, next: () => Promise<void>) => {
    if (mode === "public" && !c.req.header("authorization")) {
      await next();
      return;
    }
    const result = await authenticate(c, mode);
    if (result.user) {
      c.set("userId", result.user.id);
      c.set("sessionId", result.sessionId);
      c.set("actor", result.user);
    } else if (result.reason === "account_inactive") {
      throw new ApiError("account_inactive");
    } else if (mode === "public" && c.req.header("authorization")) {
      throw new ApiError("unauthenticated");
    }
    await next();
  };
}

export function actorOf(c: AppContext): SessionUser {
  const actor = (c.get as (key: string) => unknown)("actor") as SessionUser | undefined;
  if (!actor) throw new ApiError("unauthenticated");
  return actor;
}
