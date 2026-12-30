import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { checkAddition, checkMigrations } from "./migrations.mjs";
import {
  affected,
  increment,
  mergedBump,
  parseTag,
  plan,
  published as resolvePublished,
} from "./release.mjs";
import { smoke } from "./smoke.mjs";

const tag = "api-v1.2.3";
const web = "web-v0.2.0";
const published = (tag_name, published_at = "2026-01-01") => ({
  tag_name,
  published_at,
  draft: false,
});

test("tags are component-specific and prereleases never masquerade as stable", () => {
  assert.equal(parseTag("api", tag), "1.2.3");
  assert.throws(() => parseTag("web", "web-v2.0.0-rc.1"));
  for (const invalid of [
    web,
    "main",
    "api-v1",
    "api-v1.2.3-",
    `${tag}\n`,
    `${tag};echo`,
    "refs/tags/" + tag,
  ]) {
    assert.throws(() => parseTag("api", invalid));
  }
});

test("only the matching merged main PR can override patch", () => {
  const pr = {
    merged_at: "2026-01-01",
    base: { ref: "main" },
    merge_commit_sha: "abc",
    labels: [{ name: "release:minor" }],
  };
  const major = { ...pr, labels: [{ name: "release:major" }] };
  assert.equal(mergedBump([], "abc"), "patch");
  assert.equal(mergedBump([{ ...pr, labels: [] }], "abc"), "patch");
  assert.equal(mergedBump([pr], "abc"), "minor");
  assert.equal(mergedBump([major], "abc"), "major");
  assert.equal(
    mergedBump(
      [
        pr,
        { ...major, merged_at: null },
        { ...major, base: { ref: "topic" } },
        { ...major, merge_commit_sha: "other" },
      ],
      "abc",
    ),
    "minor",
  );
  assert.throws(
    () => mergedBump([{ ...pr, labels: [...pr.labels, ...major.labels] }], "abc"),
    /Conflicting/,
  );
});

test("per-line patch and manual increments start at 0.1.0", () => {
  assert.equal(increment(undefined, "patch"), "0.1.0");
  assert.equal(increment("1.2.9", "patch"), "1.2.10");
  assert.equal(increment("1.2.9", "minor"), "1.3.0");
  assert.equal(increment("1.2.9", "major"), "2.0.0");
  assert.throws(() => increment("0.1.0", "rc"));
});

test("auto-release scopes the Workers and skips docs, CI and native-only edits", () => {
  for (const path of [
    "apps/api/README.md",
    ".github/workflows/ci.yml",
    "docs/app.png",
    "apps/mobile/App.tsx",
  ])
    assert.deepEqual(affected([path]), { api: false, web: false });
  assert.deepEqual(affected(["apps/api/src/index.ts"]), { api: true, web: false });
  for (const path of [
    "packages/api-client/src/generated.ts",
    "packages/app/src/App.tsx",
    "apps/web/App.tsx",
  ])
    assert.deepEqual(affected([path]), { api: false, web: true });
  for (const path of ["packages/api-client/contract/openapi.json", "pnpm-lock.yaml"])
    assert.deepEqual(affected([path]), { api: true, web: true });
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "release-check-"));
  const cwd = process.cwd();
  process.chdir(root);
  t.after(() => {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  });
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  const path = "apps/api/migrations";
  mkdirSync(path, { recursive: true });
  function snapshot(file, sql) {
    if (sql === null) rmSync(`${path}/${file}`);
    else writeFileSync(`${path}/${file}`, sql);
    git("add", "-A");
    return git("write-tree");
  }
  return { git, snapshot };
}

test("frozen migrations compare git blobs including whitespace and reject missing rows or inserted numbers", (t) => {
  const { snapshot } = fixture(t);
  const file = "0001_test.sql";
  const sql = "CREATE TABLE a (id TEXT);";
  const base = snapshot(file, sql);
  const next = snapshot("0002_test.sql", "ALTER TABLE a ADD COLUMN note TEXT;");
  checkMigrations(base, next);
  assert.throws(() => checkMigrations(base, snapshot(file, sql + "\n")), /Frozen/);
  assert.throws(() => checkMigrations(base, snapshot(file, null)), /Frozen/);
  snapshot(file, sql);
  assert.throws(() => checkMigrations(base, snapshot("0001_other.sql", sql)), /append/);
});

test("additions reject destructive operations, non-null columns, and data changes", () => {
  checkAddition("-- add\nCREATE TABLE b (id TEXT); CREATE INDEX idx ON b(id);");
  for (const sql of [
    "DROP TABLE a;",
    "ALTER TABLE a ADD COLUMN name TEXT NOT NULL;",
    "DELETE FROM a",
    "CREATE TABLE b(id); UPDATE a SET id=1;",
  ])
    assert.throws(() => checkAddition(sql));
});

test("manual deployment requires published tags on main and checks both tags independently", (t) => {
  const { git, snapshot } = fixture(t);
  const tree = snapshot("0001_a.sql", "CREATE TABLE a(id);");
  const commit = (msg) =>
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit-tree",
      tree,
      "-m",
      msg,
    );
  const sha = commit("main");
  git("update-ref", "refs/remotes/origin/main", sha);
  for (const name of [tag, web]) git("update-ref", "refs/tags/" + name, sha);
  const rows = [tag, web].map((name) => ({ ...published(name), target_commitish: sha }));
  const rollback = (component, ref, history = rows) => plan({ component, ref, sha }, history);
  const pair = rollback("both", `${tag},${web}`);
  assert.equal(pair.api.sha, sha);
  assert.equal(pair.web.version, "0.2.0");
  assert.throws(() => rollback("both", tag));
  assert.throws(() => rollback("api", tag, []), /published/);
  assert.throws(() => rollback("api", tag, [{ ...rows[0], draft: true }]), /published/);
  assert.throws(() => rollback("api", tag, [{ ...rows[0], target_commitish: "main" }]), /SHA/);
  assert.equal(
    resolvePublished("web", [...rows, { ...published("web-v1.0.0", "2027-01-01"), draft: true }])
      .tag,
    web,
  );
  assert.deepEqual(
    plan({ component: "auto", sha, before: sha, ref: sha, bump: "patch" }, rows),
    {},
  );
  assert.throws(
    () => plan({ component: "api", sha, ref: "main", bump: "patch" }, rows),
    /verified/,
  );
  git("update-ref", "refs/tags/" + web, commit("unmerged"));
  assert.throws(() => rollback("web", web), /merge-base/);
});

test("a merge bumps only affected releases and rerunning the published SHA is a no-op", (t) => {
  const { git, snapshot } = fixture(t);
  const tree = snapshot("0001_a.sql", "CREATE TABLE a(id);");
  const commit = (message, parent = []) =>
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit-tree",
      git("write-tree"),
      ...parent,
      "-m",
      message,
    );
  assert.equal(tree, git("write-tree"));
  const before = commit("before");
  git("update-ref", "refs/tags/" + tag, before);
  const rows = [{ ...published(tag), target_commitish: before }];
  mkdirSync("apps/web");
  writeFileSync("apps/web/App.tsx", "web");
  writeFileSync("apps/api/app.ts", "api");
  git("add", "-A");
  const sha = commit("next", ["-p", before]);
  git("update-ref", "refs/remotes/origin/main", sha);
  const options = { component: "auto", before, sha, ref: sha, bump: "patch" };
  const result = plan(options, rows);
  assert.equal(result.api.tag, "api-v1.2.4");
  assert.equal(result.api.previous.sha, before);
  assert.equal(result.web.tag, "web-v0.1.0");
  assert.equal(result.web.previous, null);
  for (const worker of Object.values(result)) {
    git("update-ref", "refs/tags/" + worker.tag, sha);
    rows.push({ ...published(worker.tag, "2026-02-01"), target_commitish: sha });
  }
  assert.deepEqual(plan(options, rows), {});
  assert.equal(plan({ ...options, component: "web", bump: "minor" }, rows).web.tag, "web-v0.2.0");
});

test("publication creates tags at the verified SHA only on main and reserves Latest for API", (t) => {
  const root = mkdtempSync(join(tmpdir(), "publish-check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "gh"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$LOG"\n', { mode: 0o700 });
  const sha = "a".repeat(40);
  const env = {
    PATH: `${root}:${process.env.PATH}`,
    LOG: join(root, "calls"),
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: sha,
    GITHUB_REPOSITORY: "test/repo",
    API: JSON.stringify({ tag, sha, previous: { tag: "api-v1.2.2" } }),
    WEB: JSON.stringify({ tag: web, sha }),
    BOOKMARK: "test-bookmark",
  };
  const publish = () =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./release.mjs", import.meta.url)), "publish"],
      { env, stdio: "pipe" },
    );
  publish();
  const calls = readFileSync(env.LOG, "utf8");
  assert.ok(calls.includes(`ref=refs/tags/${tag} -f sha=${sha}`));
  assert.match(calls, /release create api-v1.2.3 .*--latest=true/);
  assert.match(calls, /release create web-v0.2.0 .*--latest=false/);
  assert.match(calls, /--notes-start-tag api-v1.2.2/);
  assert.match(calls, /test-bookmark/);
  env.GITHUB_REF = "refs/pull/1/merge";
  assert.throws(publish);
  env.GITHUB_REF = "refs/heads/main";
  env.BOOKMARK = "";
  assert.throws(publish);
  assert.equal(readFileSync(env.LOG, "utf8"), calls);
});

test("API smoke rejects stale version, commit and environment", async (t) => {
  let body = {
    ok: true,
    service: "gomate-v2-api",
    version: "0.1.0",
    commit: "abc",
    environment: "production",
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(body));
  await smoke("api", "0.1.0", "abc");
  await assert.rejects(smoke("api", "0.1.0", "other"));
  await assert.rejects(smoke("api", "0.2.0", "abc"));
  body.environment = "preview";
  await assert.rejects(smoke("api", "0.1.0", "abc"));
});

test("Web smoke checks both routes and exact deployed bundle, including stale caches", async (t) => {
  const html =
    '<meta name="gomate-version" content="1.0.0"><meta name="gomate-commit" content="abc"><script src="/app.0a12.js"></script>';
  const read = (path) => (path.endsWith(".js") ? Buffer.from("bundle") : html);
  let about = html,
    bundle = "bundle";
  t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response(url.endsWith(".js") ? bundle : url.endsWith("/about") ? about : html),
  );
  const verify = () => smoke("web", "1.0.0", "abc", read);
  await verify();
  for (const value of ["abc", "1.0.0", "app.0a12.js"]) {
    about = html.replace(value, "old");
    await assert.rejects(verify(), /about/);
  }
  about = html;
  bundle = "old";
  await assert.rejects(verify(), /content mismatch/);
});

test("preview smoke checks the primary endpoints and workers.dev fallbacks", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    if (url.endsWith("/healthz")) {
      return Response.json({ ok: true, environment: "preview", commit: "abc" });
    }
    return new Response('<meta name="gomate-commit" content="abc">', { status: 200 });
  });
  await smoke("preview", "dev", "abc");
  assert.deepEqual(calls.sort(), [
    "https://api-preview.gomate.live/healthz",
    "https://gomate-v2-api-preview.wujiahong2013.workers.dev/healthz",
    "https://gomate-v2-web-preview.wujiahong2013.workers.dev/",
    "https://web-preview.gomate.live/",
  ]);
});
