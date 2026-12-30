import { oauthProvider } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import { authSchema } from "./db/auth-schema";
import type { Env } from "./env";
import { sendIdentityEmail, type MailAdapter } from "./mail";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

/** Shared native client for mobile; seeded by `oauth:seed-client`. */
export const NATIVE_OAUTH_CLIENT_ID = "gomate-native";
/** OAuth opaque token lifetimes; also used by the native in-app sign-in routes. */
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 3600;
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

/**
 * Better Auth instance backed by D1.
 *
 * baseURL is the application origin (gomate-web) and basePath is /v1/auth, so
 * every cookie, redirect and OAuth metadata URL is same-origin with the Web
 * entry. The public API entry never mounts these routes (contract §0.1/§8).
 */
export function createAuth(env: Env, mailAdapter?: MailAdapter | null) {
  const appOrigin = new URL(env.APP_URL).origin;
  const secure = appOrigin.startsWith("https://");
  const db = drizzle(env.DB, { schema: authSchema });

  return betterAuth({
    appName: "GoMate",
    baseURL: appOrigin,
    basePath: "/v1/auth",
    secret: env.BETTER_AUTH_SECRET,
    logger: { disabled: true },
    database: drizzleAdapter(db as never, {
      provider: "sqlite",
      schema: authSchema,
    }),
    account: {
      additionalFields: {
        issuer: { type: "string", required: true, input: false, returned: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      sendResetPassword: async ({ user, token }) => {
        await sendIdentityEmail(
          env,
          { kind: "reset_password", to: user.email, token },
          mailAdapter,
        );
      },
    },
    emailVerification: {
      sendOnSignUp: false,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, token }) => {
        await sendIdentityEmail(env, { kind: "verify_email", to: user.email, token }, mailAdapter);
      },
    },
    user: {
      additionalFields: {
        nickname: { type: "string", required: false, input: false },
        bio: { type: "string", required: false, input: false },
        gender: { type: "string", required: false, input: false },
        birthday: { type: "date", required: false, input: false },
        role: { type: "string", required: false, defaultValue: "user", input: false },
        status: { type: "string", required: false, defaultValue: "active", input: false },
      },
    },
    session: {
      expiresIn: SESSION_TTL_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
      storeSessionInDatabase: true,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      // Account routes listed below are throttled in D1 (src/throttle.ts) so
      // limits hold across isolates; disable the per-isolate memory counter
      // for them to keep a single authority. Other routes keep the global
      // in-memory limit as a best-effort fallback.
      customRules: {
        "/sign-in/email": false,
        "/sign-up/email": false,
        "/send-verification-email": false,
        "/request-password-reset": false,
        "/get-session": false,
        "/sign-out": false,
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
      },
    },
    trustedOrigins: [appOrigin],
    databaseHooks: {
      account: {
        create: {
          before: async (account) => {
            const issuer = account.providerId === "credential" ? "local:credential" : null;
            if (!issuer) throw new Error("Unsupported account provider");
            return { data: { ...account, issuer } };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const row = await env.DB.prepare(
              "SELECT status FROM users WHERE id = ? AND deleted_at IS NULL",
            )
              .bind(session.userId)
              .first<{ status: string }>();
            return row?.status === "active";
          },
        },
      },
    },
    plugins: [
      oauthProvider({
        loginPage: "/login",
        consentPage: "/consent",
        scopes: ["profile", "email", "offline_access"],
        accessTokenExpiresIn: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
        refreshTokenExpiresIn: OAUTH_REFRESH_TOKEN_TTL_SECONDS,
        refreshTokenReuseInterval: 0,
        codeExpiresIn: 600,
        allowDynamicClientRegistration: false,
        allowUnauthenticatedClientRegistration: false,
        // Opaque access tokens only (contract §8): no JWT plugin, no id_token.
        disableJwtPlugin: true,
      }),
    ],
  });
}

export interface SessionUser {
  id: string;
  name: string;
  nickname: string | null;
  email: string;
  emailVerified: boolean;
  image: string | null;
  bio: string | null;
  gender: string | null;
  role: "user" | "admin";
  status: "active" | "suspended" | "banned" | "deleted";
  /** Parsed `users.extra` JSON object (`{}` when missing or unreadable). */
  extra: Record<string, unknown>;
  createdAt: number;
}

/** Parses the `users.extra` JSON TEXT column defensively; non-objects become `{}`. */
function parseExtraColumn(value: unknown): Record<string, unknown> {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return {};
    }
  }
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

export interface AuthLookupResult {
  user: SessionUser | null;
  /** Why the credential was rejected, if it was. */
  reason?: "unauthenticated" | "account_inactive";
}

/**
 * Opaque access token verification against D1 (contract §8).
 * The plugin stores base64url(SHA-256(token)); every private request re-reads
 * the token row, session row, client enabled flag and user status.
 */
export async function verifyOpaqueAccessToken(env: Env, token: string): Promise<AuthLookupResult> {
  if (!token) return { user: null, reason: "unauthenticated" };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = base64Url(new Uint8Array(digest));
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.nickname, u.email, u.email_verified, u.image, u.bio, u.gender, u.role, u.status, u.extra, u.created_at,
            t.expires_at AS token_expires_at, t.revoked AS token_revoked,
            c.disabled AS client_disabled,
            s.id AS session_id, s.expires_at AS session_expires_at
       FROM oauth_access_token t
       JOIN oauth_client c ON c.client_id = t.client_id
       LEFT JOIN sessions s ON s.id = t.session_id
       JOIN users u ON u.id = t.user_id
      WHERE t.token = ?`,
  )
    .bind(hash)
    .first<{
      id: string;
      name: string;
      nickname: string | null;
      email: string;
      email_verified: number;
      image: string | null;
      bio: string | null;
      gender: string | null;
      role: string;
      status: string;
      extra: unknown;
      created_at: number;
      token_expires_at: number | null;
      token_revoked: number | null;
      client_disabled: number;
      session_id: string | null;
      session_expires_at: number | null;
    }>();
  if (!row) return { user: null, reason: "unauthenticated" };
  if (row.token_revoked != null || row.token_expires_at == null || row.token_expires_at <= now) {
    return { user: null, reason: "unauthenticated" };
  }
  if (row.client_disabled) return { user: null, reason: "unauthenticated" };
  if (row.session_id == null || row.session_expires_at == null || row.session_expires_at <= now) {
    return { user: null, reason: "unauthenticated" };
  }
  if (row.status !== "active") return { user: null, reason: "account_inactive" };
  return {
    user: {
      id: row.id,
      name: row.name,
      nickname: row.nickname,
      email: row.email,
      emailVerified: row.email_verified === 1,
      image: row.image,
      bio: row.bio,
      gender: row.gender,
      role: row.role === "admin" ? "admin" : "user",
      status: row.status as SessionUser["status"],
      extra: parseExtraColumn(row.extra),
      createdAt: row.created_at,
    },
  };
}

const SESSION_COOKIE_BASE = "better-auth.session_token";
const DONT_REMEMBER_COOKIE_BASE = "better-auth.dont_remember";
const SESSION_COOKIE_TTL_MS = SESSION_TTL_SECONDS * 1000;
const SESSION_REFRESH_AGE_MS = SESSION_UPDATE_AGE_SECONDS * 1000;

function appOriginIsHttps(env: Env): boolean {
  return new URL(env.APP_URL).origin.startsWith("https://");
}

function cookieName(env: Env, base: string): string {
  return appOriginIsHttps(env) ? `__Secure-${base}` : base;
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** Better Auth signs the session token cookie as `token.base64(HMAC-SHA256)`. */
async function verifySessionCookieToken(
  cookieValue: string,
  secret: string,
): Promise<string | null> {
  const dot = cookieValue.lastIndexOf(".");
  if (dot < 1) return null;
  const token = cookieValue.slice(0, dot);
  const signature = cookieValue.slice(dot + 1);
  if (signature.length !== 44 || !signature.endsWith("=")) return null;
  try {
    const bytes = Uint8Array.from(atob(signature), (ch) => ch.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(token));
    return valid ? token : null;
  } catch {
    return null;
  }
}

async function signSessionCookieToken(token: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  let binary = "";
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return encodeURIComponent(`${token}.${btoa(binary)}`);
}

export interface CookieSessionResult {
  user: SessionUser | null;
  sessionId: string | null;
  reason?: "unauthenticated" | "account_inactive";
  /** Set-Cookie value to send when the sliding session expiry was refreshed. */
  refreshCookie?: string;
}

/**
 * Cookie session verification against D1 (Web entry). Verifies the signed
 * Better Auth session cookie with WebCrypto and reads the session, user
 * status and soft-delete flag in one session JOIN users round trip, so the
 * account state is checked fresh on every request (same rules as the opaque
 * token path). Sliding expiry mirrors Better Auth: sessions within the
 * update-age window are extended and the cookie is re-issued.
 */
export async function verifyCookieSession(
  env: Env,
  cookieHeader: string | undefined,
): Promise<CookieSessionResult> {
  const raw = readCookie(cookieHeader, cookieName(env, SESSION_COOKIE_BASE));
  if (!raw) return { user: null, sessionId: null, reason: "unauthenticated" };
  const token = await verifySessionCookieToken(raw, env.BETTER_AUTH_SECRET);
  if (!token) return { user: null, sessionId: null, reason: "unauthenticated" };
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, s.expires_at AS session_expires_at,
            u.id, u.name, u.nickname, u.email, u.email_verified, u.image, u.bio, u.gender,
            u.role, u.status, u.extra, u.created_at, u.deleted_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token = ?`,
  )
    .bind(token)
    .first<{
      session_id: string;
      session_expires_at: number;
      id: string;
      name: string;
      nickname: string | null;
      email: string;
      email_verified: number;
      image: string | null;
      bio: string | null;
      gender: string | null;
      role: string;
      status: string;
      extra: unknown;
      created_at: number;
      deleted_at: number | null;
    }>();
  if (!row || row.session_expires_at <= now) {
    return { user: null, sessionId: null, reason: "unauthenticated" };
  }
  if (row.deleted_at != null) return { user: null, sessionId: null, reason: "unauthenticated" };
  if (row.status !== "active") {
    return { user: null, sessionId: null, reason: "account_inactive" };
  }
  let refreshCookie: string | undefined;
  const dontRemember = readCookie(cookieHeader, cookieName(env, DONT_REMEMBER_COOKIE_BASE));
  if (
    row.session_expires_at - SESSION_COOKIE_TTL_MS + SESSION_REFRESH_AGE_MS <= now &&
    dontRemember == null
  ) {
    const updated = await env.DB.prepare(
      "UPDATE sessions SET expires_at = ?, updated_at = ? WHERE token = ? AND expires_at > ?",
    )
      .bind(now + SESSION_COOKIE_TTL_MS, now, token, now)
      .run();
    if ((updated.meta.changes ?? 0) === 1) {
      const signed = await signSessionCookieToken(token, env.BETTER_AUTH_SECRET);
      const secure = appOriginIsHttps(env) ? "; Secure" : "";
      refreshCookie = `${cookieName(env, SESSION_COOKIE_BASE)}=${signed}; Max-Age=${SESSION_TTL_SECONDS}; Path=/; HttpOnly${secure}; SameSite=Lax`;
    }
  }
  return {
    user: {
      id: row.id,
      name: row.name,
      nickname: row.nickname,
      email: row.email,
      emailVerified: row.email_verified === 1,
      image: row.image,
      bio: row.bio,
      gender: row.gender,
      role: row.role === "admin" ? "admin" : "user",
      status: row.status as SessionUser["status"],
      extra: parseExtraColumn(row.extra),
      createdAt: row.created_at,
    },
    sessionId: row.session_id,
    ...(refreshCookie !== undefined ? { refreshCookie } : {}),
  };
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
