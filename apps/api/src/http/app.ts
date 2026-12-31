import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { expandMediaJson } from "../modules/avatar-media";
import { renderDefaultAvatarSvg } from "../modules/avatars";
import { ApiError, errorResponse } from "./problem";
import { jsonResponse, problemResponse, svgResponse } from "./route-context";
import type { AppContext, AppDeps, AppEnv, EntryMode } from "./route-context";
import { registerAuthRoutes } from "./routes/auth";
import { registerMeRoutes } from "./routes/me";
import { registerCatalogRoutes } from "./routes/catalog";
import { registerLocationRoutes } from "./routes/locations";
import { registerActivityRoutes } from "./routes/activities";
import { registerMessagingRoutes } from "./routes/messaging";
import { registerNoticeRoutes } from "./routes/notices";
import { handleTrpcRequest } from "../trpc/adapter";
import { AvatarSeedFileParamsSchema, AvatarSeedParamsSchema } from "./schemas";

interface PublicTrpcCachePolicy {
  edgeCacheControl: string;
  tag: string;
}

const LEGACY_PUBLIC_READ_CACHE: Record<string, PublicTrpcCachePolicy> = {
  "/v1/cities": {
    edgeCacheControl: "public, max-age=300, stale-while-revalidate=300",
    tag: "cities",
  },
  "/v1/tags": { edgeCacheControl: "public, max-age=300, stale-while-revalidate=300", tag: "tags" },
  "/v1/locations": {
    edgeCacheControl: "public, max-age=60, stale-while-revalidate=60",
    tag: "locations",
  },
  "/v1/activities": {
    edgeCacheControl: "public, max-age=30, stale-while-revalidate=30",
    tag: "activities",
  },
};

const PUBLIC_TRPC_READS: Record<string, { ttlSeconds: number; tag: string }> = {
  "catalog.cities": { ttlSeconds: 300, tag: "cities" },
  "catalog.tags": { ttlSeconds: 300, tag: "tags" },
  "locations.list": { ttlSeconds: 60, tag: "locations" },
  "activities.list": { ttlSeconds: 30, tag: "activities" },
};

/**
 * Returns the cache policy only for anonymous GET tRPC batches whose every
 * procedure is viewer-independent. A cookie is excluded as well as bearer
 * authorization so a Web session can never populate an anonymous cache key.
 */
export function publicTrpcCachePolicy(request: Request): PublicTrpcCachePolicy | null {
  if (request.method !== "GET") return null;
  if (request.headers.has("authorization") || request.headers.has("cookie")) return null;
  const url = new URL(request.url);
  const legacy = LEGACY_PUBLIC_READ_CACHE[url.pathname];
  if (legacy) return legacy;
  const pathname = url.pathname;
  if (!pathname.startsWith("/v1/trpc/")) return null;
  if (url.searchParams.get("batch") !== "1") return null;
  const procedurePath = pathname.slice("/v1/trpc/".length);
  if (procedurePath.length === 0) return null;
  const procedures = procedurePath.split(",");
  const policies = procedures.map((procedure) =>
    Object.hasOwn(PUBLIC_TRPC_READS, procedure) ? PUBLIC_TRPC_READS[procedure] : undefined,
  );
  if (policies.some((policy) => policy === undefined)) return null;
  const ttlSeconds = Math.min(...policies.map((policy) => policy!.ttlSeconds));
  const tags = [...new Set(policies.map((policy) => policy!.tag))].join(",");
  return {
    edgeCacheControl: `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds}`,
    tag: tags,
  };
}

export function isPublicTrpcCacheRequest(request: Request): boolean {
  return publicTrpcCachePolicy(request) !== null;
}

export function createApp(mode: EntryMode, deps: AppDeps = {}) {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const errors = result.error.issues.map((issue) => ({
          path: issue.path.length > 0 ? issue.path.join(".") : "body",
          code: issue.code,
        }));
        return errorResponse(c, new ApiError("validation_failed", { errors }));
      }
    },
  });

  // Common response headers + request id (contract §0.1).
  app.use("*", async (c, next) => {
    const incoming = c.req.header("x-request-id");
    const requestId =
      incoming && /^[\x21-\x7e]{1,128}$/u.test(incoming) ? incoming : `req_${crypto.randomUUID()}`;
    c.set("requestId", requestId);
    c.set("userId", null);
    c.set("sessionId", null);
    await next();
    const headers = new Headers(c.res.headers);
    headers.set("X-Request-Id", requestId);
    const path = c.req.path;
    const isApi = path === "/v1" || path.startsWith("/v1/");
    // Default is no-store; only anonymous, viewer-independent tRPC reads carry
    // an edge-only cache policy. Cloudflare honors the CDN directive (and strips
    // it before the client), while browsers always receive no-store.
    const publicCache = publicTrpcCachePolicy(c.req.raw);
    if (publicCache && c.res.status === 200 && !headers.has("Set-Cookie")) {
      headers.set("Cache-Control", "no-store");
      headers.set("Cloudflare-CDN-Cache-Control", publicCache.edgeCacheControl);
      headers.set("Cache-Tag", publicCache.tag);
    } else if (isApi && !headers.has("Cache-Control")) {
      headers.set("Cache-Control", "no-store");
    }
    // Response boundary for stored avatar URLs: D1 stores relative
    // `/v1/media/...` (uploaded) and `/v1/avatars/<seed>.svg` (generated)
    // paths in `users.image`; JSON DTOs and auth responses return absolute URLs
    // on the request origin. Bodies without such fields pass through verbatim.
    let body: BodyInit | null = c.res.body;
    const contentType = (headers.get("Content-Type") ?? "").toLowerCase();
    if (
      isApi &&
      c.res.status >= 200 &&
      c.res.status < 300 &&
      contentType.includes("application/json") &&
      c.res.body !== null
    ) {
      const text = await c.res.text();
      const expanded = expandMediaJson(new URL(c.req.url).origin, text);
      if (expanded !== null) {
        headers.delete("Content-Length");
        body = expanded;
      } else {
        body = text;
      }
    }
    c.res = new Response(body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    });
  });

  // Web entry: cookie-dependent writes require the app Origin (contract §0.1/§8).
  if (mode === "web") {
    app.use("*", async (c, next) => {
      const method = c.req.method.toUpperCase();
      const path = c.req.path;
      const isWrite = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
      const originExempt = path === "/v1/auth/oauth2/token" || path === "/v1/auth/oauth2/revoke";
      if (isWrite && path.startsWith("/v1/") && !originExempt) {
        const expected = new URL(c.env.APP_URL).origin;
        if (c.req.header("origin") !== expected) throw new ApiError("origin_not_allowed");
      }
      await next();
    });
  }

  const handleTrpc = (c: AppContext) =>
    handleTrpcRequest(c.req.raw, c.env, mode, c.get("requestId") as string, deps.mailAdapter);
  app.all("/v1/trpc", handleTrpc);
  app.all("/v1/trpc/*", handleTrpc);

  app.onError((error, c) => {
    if (error instanceof ApiError) return errorResponse(c, error);
    console.error(
      "unhandled_error",
      error instanceof Error ? `${error.name}: ${error.message}` : typeof error,
    );
    return errorResponse(c, new ApiError("internal_error"));
  });

  app.notFound((c) => errorResponse(c, new ApiError("not_found")));

  app.openapi(
    createRoute({
      method: "get",
      path: "/healthz",
      responses: {
        200: jsonResponse(
          z.object({
            ok: z.literal(true),
            service: z.string(),
            environment: z.string(),
            version: z.string(),
            commit: z.string(),
          }),
          "Service health",
        ),
      },
    }),
    (c) =>
      c.json({
        ok: true as const,
        service: "gomate-v2-api",
        environment: c.env.ENVIRONMENT ?? "unknown",
        version: c.env.RELEASE_VERSION ?? "dev",
        commit: c.env.RELEASE_COMMIT ?? "unknown",
      }),
  );

  // -------------------------------------------------------------------------
  // Default avatars (public, seed = user_id, no DB read)
  // -------------------------------------------------------------------------
  // Public contract: GET /v1/avatars/{seed}.svg. Hono cannot express a literal
  // `.svg` suffix on a path parameter, so the OpenAPI document and the runtime
  // route are registered separately: the contract path uses
  // AvatarSeedParamsSchema, while the hidden runtime route matches the whole
  // segment, validates `{uuid}.svg` and strips the extension.
  app.openAPIRegistry.registerPath(
    createRoute({
      method: "get",
      path: "/v1/avatars/{seed}.svg",
      request: { params: AvatarSeedParamsSchema },
      responses: {
        200: svgResponse("Default winkfold Doodles avatar SVG"),
        400: problemResponse("Validation failed"),
      },
    }),
  );
  app.openapi(
    createRoute({
      method: "get",
      hide: true,
      path: "/v1/avatars/{seed}",
      request: { params: AvatarSeedFileParamsSchema },
      responses: {
        200: svgResponse("Default winkfold Doodles avatar SVG"),
        400: problemResponse("Validation failed"),
      },
    }),
    async (c) => {
      const svg = await renderDefaultAvatarSvg(c.req.valid("param").seed);
      return c.body(svg, 200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      });
    },
  );

  // -------------------------------------------------------------------------

  registerAuthRoutes(app, mode, deps);
  registerMeRoutes(app, mode, deps);
  registerCatalogRoutes(app, mode, deps);
  registerLocationRoutes(app, mode, deps);
  registerActivityRoutes(app, mode, deps);
  registerMessagingRoutes(app, mode, deps);
  registerNoticeRoutes(app, mode, deps);

  return app;
}

/** Shared OpenAPI 3.1 metadata used by export/check scripts and tests. */
export const OPENAPI_CONFIG = {
  openapi: "3.1.0",
  info: {
    title: "GoMate API",
    version: "0.1.0-phase0",
    description: "Phase 1 contract implementation — Phase 0 verified subset.",
  },
  servers: [{ url: "https://api.gomate.local", description: "API origin (bearer)" }],
} as const;
