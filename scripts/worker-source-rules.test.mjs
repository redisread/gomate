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
  for (const event of ['"upload_failed"', '`upload_failed`']) {
    await check(`${loggerImport}log.warn(${event});`, []);
  }
  for (const event of ['requestId', '`upload_${id}`', '"UploadFailed"', '"upload__failed"', '"ok"']) {
    await check(`${loggerImport}log["warn"](${event});`, ["custom/worker-log-event"]);
  }
  await check(`${loggerImport}const { error: report } = log; report(input);`, ["custom/worker-log-event"]);
  await check('const log = { warn() {} }; log.warn(requestId);', []);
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
