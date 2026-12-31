import { describe, expect, it } from "vitest";
import { STATIC_AUTH_PATHS } from "../src/http/openapi-auth";
import { buildOpenApiDocument } from "../src/scripts/openapi-document";

interface OpenApiDoc {
  paths: Record<string, Record<string, Record<string, unknown>>>;
  components: { schemas: Record<string, unknown> };
}

const EXPECTED_AUTH_ROUTES: Array<[string, string]> = [
  // Better Auth account routes (contract §1)
  ["/v1/auth/sign-up/email", "post"],
  ["/v1/auth/sign-in/email", "post"],
  ["/v1/auth/sign-out", "post"],
  ["/v1/auth/get-session", "get"],
  ["/v1/auth/send-verification-email", "post"],
  ["/v1/auth/verify-email", "get"],
  ["/v1/auth/request-password-reset", "post"],
  ["/v1/auth/reset-password", "post"],
  // OAuth 2.1 provider endpoints (contract §8)
  ["/v1/auth/oauth2/authorize", "get"],
  ["/v1/auth/oauth2/consent", "post"],
  ["/v1/auth/oauth2/token", "post"],
  ["/v1/auth/oauth2/revoke", "post"],
  ["/v1/auth/oauth2/userinfo", "get"],
  ["/v1/auth/.well-known/oauth-authorization-server", "get"],
  ["/.well-known/oauth-authorization-server/v1/auth", "get"],
];

describe("OpenAPI snapshot static auth entries", () => {
  it("lists every Better Auth and OAuth provider route in the generated document", () => {
    const doc = JSON.parse(buildOpenApiDocument()) as OpenApiDoc;
    for (const [path, method] of EXPECTED_AUTH_ROUTES) {
      expect(doc.paths[path]?.[method], `${method.toUpperCase()} ${path}`).toBeDefined();
    }
  });

  it("declares the static auth schemas without dropping generated ones", () => {
    const doc = JSON.parse(buildOpenApiDocument()) as OpenApiDoc;
    for (const name of ["AuthUser", "AuthSession", "OAuthTokenResponse", "OAuthError"]) {
      expect(doc.components.schemas[name], name).toBeDefined();
    }
    expect(doc.components.schemas.Problem).toBeDefined();
    expect(doc.components.schemas.Me).toBeDefined();
  });

  it("uses Problem Details for account routes and RFC 6749 errors for token/revoke", () => {
    const doc = JSON.parse(buildOpenApiDocument()) as OpenApiDoc;
    const signIn429 = doc.paths["/v1/auth/sign-in/email"]?.post?.responses as Record<
      string,
      unknown
    >;
    expect(JSON.stringify(signIn429["429"])).toContain("application/problem+json");
    expect(JSON.stringify(signIn429["429"])).toContain("Retry-After");

    const token400 = (
      doc.paths["/v1/auth/oauth2/token"]?.post?.responses as Record<string, unknown>
    )["400"];
    expect(JSON.stringify(token400)).toContain("#/components/schemas/OAuthError");
    expect(JSON.stringify(token400)).not.toContain("application/problem+json");
  });

  it("covers every statically declared path and method", () => {
    const doc = JSON.parse(buildOpenApiDocument()) as OpenApiDoc;
    for (const [path, operations] of Object.entries(STATIC_AUTH_PATHS)) {
      for (const method of Object.keys(operations)) {
        expect(doc.paths[path]?.[method], `${method.toUpperCase()} ${path}`).toBeDefined();
      }
    }
  });
});
