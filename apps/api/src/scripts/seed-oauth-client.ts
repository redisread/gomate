/**
 * Register the shared native OAuth client `gomate-native` in a D1 database.
 *
 * Usage (from the repo root):
 *   pnpm --filter @gomate/api run oauth:seed-client -- --local
 *   pnpm --filter @gomate/api run oauth:seed-client -- --remote --env preview
 *   pnpm --filter @gomate/api run oauth:seed-client -- --remote --env production --yes-production
 *
 * The INSERT is `INSERT OR IGNORE` on the unique `client_id`, so running it
 * again changes nothing; after writing, the row is read back and checked
 * against the expected registration. Production (`--env production`) is
 * refused unless `--remote --env production --yes-production` is passed:
 * registering the client in production needs explicit confirmation.
 *
 * If the shell has CLOUDFLARE_API_TOKEN without the needed scope, run with
 * `env -u CLOUDFLARE_API_TOKEN` to use the local wrangler login.
 */
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** The native client used by the mobile host. */
export const NATIVE_OAUTH_CLIENT = {
  id: "client-gomate-native",
  clientId: "gomate-native",
  name: "GoMate 客户端",
  redirectUris: ["gomate-auth://auth/callback"],
  scopes: ["profile", "email", "offline_access"],
  grantTypes: ["authorization_code", "refresh_token"],
  responseTypes: ["code"],
} as const;

const CLIENT_COLUMNS =
  "id, client_id, client_secret, disabled, skip_consent, scopes, client_credentials_scopes, " +
  "created_at, updated_at, name, redirect_uris, token_endpoint_auth_method, application_type, " +
  "grant_types, response_types, require_pkce, dpop_bound_access_tokens";

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlJson(value: readonly string[]): string {
  return sqlString(JSON.stringify(value));
}

/** Idempotent registration SQL; shared by the CLI and its tests. */
export const SEED_NATIVE_OAUTH_CLIENT_SQL = `INSERT OR IGNORE INTO oauth_client (
  id, client_id, client_secret, disabled, skip_consent, scopes, client_credentials_scopes,
  created_at, updated_at, name, redirect_uris, token_endpoint_auth_method, application_type,
  grant_types, response_types, require_pkce, dpop_bound_access_tokens
) VALUES (
  ${sqlString(NATIVE_OAUTH_CLIENT.id)},
  ${sqlString(NATIVE_OAUTH_CLIENT.clientId)},
  NULL,
  0,
  0,
  ${sqlJson(NATIVE_OAUTH_CLIENT.scopes)},
  '[]',
  CAST(unixepoch() * 1000 AS INTEGER),
  CAST(unixepoch() * 1000 AS INTEGER),
  ${sqlString(NATIVE_OAUTH_CLIENT.name)},
  ${sqlJson(NATIVE_OAUTH_CLIENT.redirectUris)},
  'none',
  'native',
  ${sqlJson(NATIVE_OAUTH_CLIENT.grantTypes)},
  ${sqlJson(NATIVE_OAUTH_CLIENT.responseTypes)},
  1,
  0
)`;

export const VERIFY_NATIVE_OAUTH_CLIENT_SQL = `SELECT ${CLIENT_COLUMNS} FROM oauth_client WHERE client_id = ${sqlString(NATIVE_OAUTH_CLIENT.clientId)} LIMIT 1`;

function sameJson(value: unknown, expected: readonly string[]): boolean {
  try {
    return JSON.stringify(JSON.parse(String(value))) === JSON.stringify(expected);
  } catch {
    return false;
  }
}

/**
 * Lists the differences between a stored `oauth_client` row and the expected
 * registration. An empty list means the row is exactly what the native apps
 * need; anything else makes the script exit non-zero without overwriting it.
 */
export function nativeOAuthClientProblems(row: Record<string, unknown> | undefined): string[] {
  if (!row) return ["oauth_client row is missing"];
  const problems: string[] = [];
  const expect = (field: string, actual: unknown, wanted: unknown): void => {
    if (actual !== wanted)
      problems.push(`${field}: expected ${JSON.stringify(wanted)}, got ${JSON.stringify(actual)}`);
  };
  expect("id", row["id"], NATIVE_OAUTH_CLIENT.id);
  expect("client_id", row["client_id"], NATIVE_OAUTH_CLIENT.clientId);
  expect("client_secret", row["client_secret"], null);
  expect("disabled", row["disabled"], 0);
  expect("skip_consent", row["skip_consent"], 0);
  expect("name", row["name"], NATIVE_OAUTH_CLIENT.name);
  expect("application_type", row["application_type"], "native");
  expect("token_endpoint_auth_method", row["token_endpoint_auth_method"], "none");
  expect("require_pkce", row["require_pkce"], 1);
  expect("dpop_bound_access_tokens", row["dpop_bound_access_tokens"], 0);
  if (!sameJson(row["redirect_uris"], NATIVE_OAUTH_CLIENT.redirectUris)) {
    problems.push(
      `redirect_uris: expected ${JSON.stringify(NATIVE_OAUTH_CLIENT.redirectUris)}, got ${JSON.stringify(row["redirect_uris"])}`,
    );
  }
  if (!sameJson(row["scopes"], NATIVE_OAUTH_CLIENT.scopes)) {
    problems.push(
      `scopes: expected ${JSON.stringify(NATIVE_OAUTH_CLIENT.scopes)}, got ${JSON.stringify(row["scopes"])}`,
    );
  }
  if (!sameJson(row["client_credentials_scopes"], [])) {
    problems.push(
      `client_credentials_scopes: expected [], got ${JSON.stringify(row["client_credentials_scopes"])}`,
    );
  }
  if (!sameJson(row["grant_types"], NATIVE_OAUTH_CLIENT.grantTypes)) {
    problems.push(
      `grant_types: expected ${JSON.stringify(NATIVE_OAUTH_CLIENT.grantTypes)}, got ${JSON.stringify(row["grant_types"])}`,
    );
  }
  if (!sameJson(row["response_types"], NATIVE_OAUTH_CLIENT.responseTypes)) {
    problems.push(
      `response_types: expected ${JSON.stringify(NATIVE_OAUTH_CLIENT.responseTypes)}, got ${JSON.stringify(row["response_types"])}`,
    );
  }
  return problems;
}

interface Options {
  target?: "local" | "remote";
  env?: string;
  config: string;
  yesProduction: boolean;
}

export type NativeOAuthClientSeedTarget =
  | { kind: "ok"; env: "local" | "preview" | "production"; envArgs: string[]; label: string }
  | { kind: "refused"; message: string };

/**
 * Resolves which D1 database the CLI writes to. Production is never the
 * default and is only allowed with `--remote --env production --yes-production`.
 */
export function resolveNativeOAuthClientTarget(input: {
  target?: "local" | "remote";
  env?: string;
  yesProduction?: boolean;
}): NativeOAuthClientSeedTarget {
  if (input.target !== "remote") {
    if (input.env !== undefined) {
      return {
        kind: "refused",
        message: `Refusing --env ${input.env} with --local: only --remote accepts --env.`,
      };
    }
    return { kind: "ok", env: "local", envArgs: [], label: "local D1" };
  }
  const env = input.env ?? "preview";
  if (env === "preview") {
    return {
      kind: "ok",
      env: "preview",
      envArgs: ["--env", "preview"],
      label: "preview D1 (gomate-v2-db-preview)",
    };
  }
  if (env === "production") {
    if (!input.yesProduction) {
      return {
        kind: "refused",
        message:
          "Refusing --remote --env production without --yes-production: registering the native client in production needs explicit confirmation.",
      };
    }
    return {
      kind: "ok",
      env: "production",
      envArgs: [],
      label: "production D1 (gomate-v2-db)",
    };
  }
  return {
    kind: "refused",
    message: `Refusing --env ${env}: only preview and production (with --yes-production) are allowed for this script.`,
  };
}

function usage(): never {
  process.stderr.write(
    [
      "Usage: pnpm --filter @gomate/api run oauth:seed-client -- (--local | --remote [--env preview|production]) [options]",
      "",
      "  --local             Run against the local D1 state.",
      "  --remote            Run against a remote D1 database (default env: preview).",
      "  --env <name>        Wrangler environment for --remote: preview (default) or production.",
      "  --yes-production    Required together with --remote --env production.",
      "  --config <path>     Wrangler config path relative to apps/api (default: wrangler.jsonc).",
      "",
      "Production is refused unless --remote --env production --yes-production is passed.",
      "",
    ].join("\n"),
  );
  process.exit(2);
}

function parseArgs(argv: string[]): Options {
  const options: Options = { config: "wrangler.jsonc", yesProduction: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    const value = (name: string): string => {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        process.stderr.write(`Missing value for ${name}\n`);
        usage();
      }
      i += 1;
      return next;
    };
    switch (arg) {
      case "--":
        // pnpm forwards the separator literally; ignore it.
        break;
      case "--help":
      case "-h":
        usage();
        break;
      case "--local":
        if (options.target === "remote") usage();
        options.target = "local";
        break;
      case "--remote":
        if (options.target === "local") usage();
        options.target = "remote";
        break;
      case "--env":
        options.env = value("--env");
        break;
      case "--config":
        options.config = value("--config");
        break;
      case "--yes-production":
        options.yesProduction = true;
        break;
      default:
        process.stderr.write(`Unknown argument: ${arg}\n`);
        usage();
    }
  }
  if (!options.target) usage();
  if (options.target === "local" && options.env !== undefined) usage();
  return options;
}

function executeSql(sql: string, options: Options, envArgs: string[]): Record<string, unknown>[] {
  const args = [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "DB",
    options.target === "remote" ? "--remote" : "--local",
    ...envArgs,
    "--config",
    options.config,
    "--json",
    "--command",
    sql,
  ];
  const result = spawnSync("pnpm", args, {
    cwd: apiDir,
    encoding: "utf8",
    env: process.env,
  });
  if (result.error) {
    process.stderr.write(`Failed to run wrangler: ${result.error.message}\n`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout || "wrangler d1 execute failed\n");
    process.exit(1);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    process.stderr.write(`Unexpected wrangler output:\n${result.stdout}\n`);
    process.exit(1);
  }
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (
    !first ||
    typeof first !== "object" ||
    !Array.isArray((first as { results?: unknown }).results)
  ) {
    process.stderr.write(`Unexpected wrangler result:\n${result.stdout}\n`);
    process.exit(1);
  }
  return (first as { results: Record<string, unknown>[] }).results;
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const plan = resolveNativeOAuthClientTarget(options);
  if (plan.kind === "refused") {
    process.stderr.write(`${plan.message}\n`);
    process.exit(2);
  }
  const envArgs = plan.envArgs;
  const label = plan.label;

  const before = executeSql(VERIFY_NATIVE_OAUTH_CLIENT_SQL, options, envArgs)[0];
  executeSql(SEED_NATIVE_OAUTH_CLIENT_SQL, options, envArgs);
  const row = executeSql(VERIFY_NATIVE_OAUTH_CLIENT_SQL, options, envArgs)[0];
  const problems = nativeOAuthClientProblems(row);
  if (problems.length > 0) {
    process.stderr.write(
      `oauth_client ${NATIVE_OAUTH_CLIENT.clientId} in ${label} does not match the expected registration:\n` +
        problems.map((problem) => `  - ${problem}\n`).join("") +
        "Existing row was left unchanged; fix it explicitly before rerunning.\n",
    );
    process.exit(1);
  }
  process.stdout.write(
    `OAuth client ${NATIVE_OAUTH_CLIENT.clientId} (${NATIVE_OAUTH_CLIENT.name}) ${
      before ? "already present and verified" : "seeded and verified"
    } in ${label}.\n`,
  );
}

const invokedPath = process.argv[1];
if (invokedPath && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  main();
}
