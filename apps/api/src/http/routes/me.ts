import { createRoute, z } from "@hono/zod-openapi";
import {
  AVATAR_CONTENT_TYPE,
  AVATAR_MAX_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  deleteAvatarMediaPath,
  getAvatarMedia,
  normalizeAvatarImageType,
  putAvatarMedia,
  sniffImageType,
  stripImageMetadata,
} from "../../modules/avatar-media";
import { meDto, setAvatarImage } from "../../modules/identity";
import { consumeThrottle, THROTTLE_POLICIES } from "../../throttle";
import { ApiError } from "../problem";
import { actorOf, jsonResponse, problemResponse, requireAuth } from "../route-context";
import type { AppDeps, EntryMode, RouteApp } from "../route-context";
import { MediaAvatarParamsSchema, MeSchema } from "../schemas";

export function registerMeRoutes(app: RouteApp, mode: EntryMode, _deps: AppDeps): void {
  // -------------------------------------------------------------------------
  // Uploaded avatar (R2 MEDIA) + public media read
  // -------------------------------------------------------------------------
  // Contract: POST /v1/me/avatar (multipart/form-data, field `file`). The
  // contract entry is registered separately from the hidden runtime route so
  // the hand-written checks below own the size/type/magic-byte error codes
  // instead of the generic form validator.
  app.openAPIRegistry.registerPath(
    createRoute({
      method: "post",
      path: "/v1/me/avatar",
      request: {
        body: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: z.object({
                file: z.string().openapi({ type: "string", format: "binary" }),
              }),
            },
          },
        },
      },
      responses: {
        200: jsonResponse(MeSchema, "Updated current user with the uploaded avatar"),
        400: problemResponse("Validation failed (missing file, unsupported type or invalid image)"),
        401: problemResponse("Unauthenticated"),
        403: problemResponse("Account is not active"),
        413: problemResponse("File exceeds 2 MiB (payload_too_large)"),
        429: problemResponse("Rate limited"),
      },
    }),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/me/avatar",
      hide: true,
      middleware: [requireAuth(mode)],
      responses: {
        200: jsonResponse(MeSchema, "Updated current user with the uploaded avatar"),
        400: problemResponse("Validation failed"),
        401: problemResponse("Unauthenticated"),
        403: problemResponse("Account is not active"),
        413: problemResponse("Payload too large"),
        429: problemResponse("Rate limited"),
      },
    }),
    async (c) => {
      const actor = actorOf(c);
      const throttle = await consumeThrottle(c.env, THROTTLE_POLICIES.avatarUpload, {
        user: actor.id,
      });
      if (!throttle.allowed) {
        throw new ApiError("rate_limited", {
          headers: { "Retry-After": String(throttle.retryAfterSeconds) },
        });
      }
      const declaredLength = Number(c.req.header("content-length") ?? NaN);
      if (
        Number.isFinite(declaredLength) &&
        declaredLength > AVATAR_MAX_BYTES + MULTIPART_OVERHEAD_BYTES
      ) {
        throw new ApiError("payload_too_large");
      }
      let form: FormData;
      try {
        form = await c.req.raw.formData();
      } catch {
        throw new ApiError("validation_failed", {
          errors: [{ path: "body.file", code: "required" }],
        });
      }
      const entry = form.get("file");
      if (entry === null || typeof entry === "string") {
        throw new ApiError("validation_failed", {
          errors: [{ path: "body.file", code: "required" }],
        });
      }
      const file = entry as File;
      if (file.size > AVATAR_MAX_BYTES) throw new ApiError("payload_too_large");
      if (file.size === 0) {
        throw new ApiError("validation_failed", {
          errors: [{ path: "body.file", code: "invalid_image" }],
        });
      }
      const declared = normalizeAvatarImageType(file.type);
      if (declared === null) {
        throw new ApiError("validation_failed", {
          errors: [{ path: "body.file", code: "unsupported_type" }],
        });
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length > AVATAR_MAX_BYTES) throw new ApiError("payload_too_large");
      if (sniffImageType(bytes) !== declared) {
        throw new ApiError("validation_failed", {
          errors: [{ path: "body.file", code: "invalid_image" }],
        });
      }
      const clean = stripImageMetadata(declared, bytes);
      const stored = await putAvatarMedia(c.env, actor.id, declared, clean);
      await setAvatarImage(c.env, actor.id, stored.path);
      if (actor.image !== null && actor.image !== stored.path) {
        await deleteAvatarMediaPath(c.env, actor.image);
      }
      return c.json(meDto({ ...actor, image: stored.path }), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/media/avatars/{user_id}/{file}",
      request: { params: MediaAvatarParamsSchema },
      responses: {
        200: {
          content: {
            "image/jpeg": { schema: z.string() },
            "image/png": { schema: z.string() },
            "image/webp": { schema: z.string() },
          },
          description: "Uploaded avatar image bytes",
        },
        400: problemResponse("Validation failed"),
        404: problemResponse("Not found"),
      },
    }),
    async (c) => {
      const { user_id, file } = c.req.valid("param");
      const object = await getAvatarMedia(c.env, `avatars/${user_id}/${file}`);
      if (object === null || object.body === null) throw new ApiError("not_found");
      const ext = file.slice(file.lastIndexOf(".") + 1);
      return c.body(object.body, 200, {
        "Content-Type": AVATAR_CONTENT_TYPE[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      });
    },
  );
}
