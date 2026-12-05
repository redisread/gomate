import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const eslint = new ESLint({ cwd: fileURLToPath(new URL("../", import.meta.url)) });
// Use a path in the real TypeScript project. lintText keeps fixture contents in memory.
const source = "src/server/routes/regions.ts";
const loggerImport = 'import { logger as log } from "../lib/logger";\n';
const sqlImport = 'import { sql as query } from "drizzle-orm";\n';
const binding = 'declare const store: D1Database;\n';

async function check(code, rules, filePath = source) {
  const [result] = await eslint.lintText(code, { filePath });
  assert.deepEqual(result.messages.map((message) => message.ruleId), rules, code);
}

test("Worker log events are stable lowercase literals", async () => {
  for (const event of ['"upload_failed"', '`upload_failed`', '"upload_failed" as const']) {
    await check(`${loggerImport}log.warn(${event});`, []);
  }
  for (const event of ['requestId', 'requestId as "upload_failed"', '`upload_${id}`', '"UploadFailed"', '"upload__failed"', '"ok"']) {
    await check(`${loggerImport}log["warn"](${event});`, ["custom/worker-log-event"]);
  }
  await check(`${loggerImport}const { error: report } = log; report(input);`, ["custom/worker-log-event"]);
  await check('const log = { warn() {} }; log.warn(requestId);', []);
});

test("Astro TypeScript endpoints use the Worker checks, including nested routes", async () => {
  for (const path of ["src/pages/sitemap.xml.ts", "src/pages/.well-known/apple-app-site-association.ts"]) {
    const code = 'import { logger } from "@/server/lib/logger";\n' + binding + `
      export function GET() {
        console.warn("debug");
        logger.warn(String(Date.now()));
        return store.prepare("BEGIN");
      }`;
    await check(code, ["no-console", "custom/worker-log-event", "custom/worker-sql"], path);
  }
});

test("typed prepare checks conditional returns of local SQL helpers", async () => {
  const builder = 'import { buildStatement } from "../../../tests/fixtures/worker-sql-builder";\n';
  const setup = binding + 'declare const enabled: boolean;\n';
  await check(builder + setup + 'store.prepare(buildStatement(enabled, "id"));', ["custom/worker-sql"]);
  const conditional = 'const build = (flag: boolean, name: string) => flag ? `SELECT ${name}` : `DROP TABLE ${name}`;';
  await check(setup + conditional + 'store.prepare(build(enabled, "draft"));', ["custom/worker-sql"]);
});

test("typed prepare accepts the existing random-location SELECT and opaque runtime SQL", async () => {
  const builder = 'import { buildRandomLocationSql } from "./locations/random-query";\n';
  await check(builder + binding + 'store.prepare(buildRandomLocationSql(["recent"]));', []);
  await check(binding + 'declare const input: string; const build = (sql: string) => sql; store.prepare(build(input));', []);
  await check(binding + `
    function build(name: string) {
      function label() { return "BEGIN"; }
      return label() === name ? "SELECT 1" : "SELECT 2";
    }
    store.prepare(build("id"));`, []);
});

test("Worker console logging goes through the sanitizer, including email templates", async () => {
  await check('console.error(error.stack);', ["no-console"]);
  await check('console.warn(locale);', ["no-console"], "src/server/lib/email-i18n.ts");
  await check('console.warn(entry);', [], "src/server/lib/logger.ts");
  await check(`${loggerImport}log.error(input);`, [], "src/server/routes/example.test.ts");
});

test("runtime D1 SQL rejects schema changes and explicit transaction boundaries", async () => {
  for (const code of [
    `${binding}store.exec("-- migration\\nCrEaTe TABLE t (id INTEGER)");`,
    `${binding}store.withSession().prepare(\`ALTER TABLE t ADD COLUMN c\`);`,
    `${binding}store.exec("SELECT 1; /* next */ bEgIn IMMEDIATE");`,
    `${binding}store.prepare("commit transaction");`,
    `${binding}const statement = "BEGIN"; store.exec(statement);`,
    'declare const repo: import("../db").Db; repo.run("BEGIN");',
    `${sqlImport}export const ddl = query\`DROP INDEX x\`;`,
    `${sqlImport}query.raw("CREATE UNIQUE INDEX i ON t(c)");`,
  ]) await check(code, ["custom/worker-sql"]);
});

test("runtime D1 SQL accepts conditional writes, bound values and quoted SQL keywords", async () => {
  for (const code of [
    `${binding}store.batch([store.prepare("UPDATE t SET n = n + 1 WHERE n < ?").bind(2)]);`,
    `${binding}store.exec(\`SELECT ';BEGIN'';DROP TABLE', "a;COMMIT"; -- CREATE TABLE\\nSELECT 2\`);`,
    `${sqlImport}export const select = query\`SELECT \${id} FROM t\`;`,
    'const db = new Map(); db.get("BEGIN");',
    '/x/.exec("BEGIN");',
  ]) await check(code, []);
  await check('db.exec("BEGIN");', [], "src/server/routes/example.test.ts");
});
