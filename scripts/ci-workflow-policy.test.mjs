import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("runs the required validation job only for pull requests targeting main", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );

  assert.match(workflow, /^on:\n {2}pull_request:\n {4}branches: \[main\]$/mu);
  assert.doesNotMatch(workflow, /^ {2}push:/mu);
  assert.match(workflow, /^ {2}validate:$/mu);
});

test("labels pull requests from trusted path rules", async () => {
  const [workflow, config] = await Promise.all([
    readFile(
      new URL("../.github/workflows/labeler.yml", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../.github/labeler.yml", import.meta.url), "utf8"),
  ]);

  assert.match(workflow, /^ {2}pull_request_target:$/mu);
  assert.match(workflow, /^ {2}contents: read$/mu);
  assert.match(workflow, /^ {2}pull-requests: write$/mu);
  assert.match(workflow, /^ {2}issues: write$/mu);
  assert.match(workflow, /uses: actions\/github-script@v9/u);
  assert.match(workflow, /github\.rest\.issues\.createLabel/u);
  assert.match(workflow, /uses: actions\/labeler@v7/u);
  assert.match(workflow, /^ {10}sync-labels: true$/mu);
  assert.doesNotMatch(workflow, /actions\/checkout|^\s*run:/mu);

  for (const [label, representativePath] of [
    ["frontend", "src/components/**"],
    ["backend", "src/server/**"],
    ["database", "migrations/**"],
    ["i18n", "public/locales/**"],
    ["tests", "e2e/**"],
    ["actions", ".github/workflows/**"],
    ["actions", ".github/actions/**"],
    ["dependencies", "pnpm-lock.yaml"],
    ["documentation", "docs/**"],
  ]) {
    assert.match(config, new RegExp(`^${label}:$`, "mu"));
    assert.ok(config.includes(`- "${representativePath}"`));
    assert.ok(workflow.includes(`name: "${label}"`));
  }
});

test("each application job checks out the repository before running the shared setup", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const setup = "        uses: ./.github/actions/setup-toolchain";
  const firstSteps = [
    "",
    "    steps:",
    "      - name: Checkout",
    "        uses: actions/checkout@v7",
    "",
    "      - name: Set up toolchain and dependencies",
    setup,
    "",
    "",
  ].join("\n");
  for (const job of ["checks", "unit", "database", "worker", "e2e"]) {
    const block = workflow.split(`\n  ${job}:\n`)[1]?.split(/\n {2}\w+:/u)[0];
    assert.ok(
      block?.includes(firstSteps),
      `${job} must run shared setup immediately after checkout`,
    );
    assert.equal(block.split(setup).length - 1, 1, job);
    assert.doesNotMatch(
      block,
      /pnpm\/action-setup|actions\/setup-node|pnpm install/u,
    );
  }

  const docs = workflow.split("\n  docs:\n")[1]?.split(/\n {2}[\w-]+:/u)[0];
  assert.ok(docs, "missing documentation job");
  assert.match(docs, /node-version-file: \.node-version/u);
  assert.doesNotMatch(docs, /setup-toolchain|pnpm|cache:/u);
});

test("shared setup reads pinned toolchain versions, checks them and installs from the lockfile", async () => {
  const action = await readFile(
    new URL("../.github/actions/setup-toolchain/action.yml", import.meta.url),
    "utf8",
  );
  assert.match(action, /^runs:\n {2}using: composite\n {2}steps:$/mu);
  assert.doesNotMatch(
    action,
    /node-version:|version:|continue-on-error:|\bif:/u,
  );
  const steps = action
    .split("\n  steps:\n")[1]
    .split(/(?=^ {4}- )/mu)
    .map((step) => step.trimEnd().replace(/^ {4}- name: .+\n/u, ""));
  assert.deepEqual(steps, [
    "      uses: pnpm/action-setup@v6",
    [
      "      uses: actions/setup-node@v7",
      "      with:",
      "        node-version-file: .node-version",
      "        cache: pnpm",
    ].join("\n"),
    "      shell: sh\n      run: node scripts/check-toolchain.mjs",
    "      shell: sh\n      run: pnpm install --frozen-lockfile",
  ]);
});

test("parallel jobs preserve every application gate and all E2E shards", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const { scripts } = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  for (const command of scripts["test:ci"].split(" && ")) {
    assert.ok(
      workflow.includes(`run: ${command}\n`),
      `Missing CI gate: ${command}`,
    );
  }
  for (const command of [
    "pnpm audit --prod --audit-level high",
    "pnpm worker:types",
    "pnpm worker:dry-run",
    "pnpm worker:size",
  ]) {
    assert.ok(
      workflow.includes(`run: ${command}\n`),
      `Missing CI gate: ${command}`,
    );
  }
  assert.match(
    workflow,
    /needs: \[changes, docs, checks, unit, database, worker, e2e\]/u,
  );
  assert.match(workflow, /fail-fast: false/u);
  assert.match(workflow, /shard: \[1, 2, 3, 4, 5, 6\]/u);
  assert.match(
    workflow,
    /pnpm test:e2e:ci --shard=\$\{\{ matrix.shard \}\}\/6/u,
  );
  assert.match(workflow, /gomate-e2e-\$\{\{ matrix.shard \}\}/u);
  assert.doesNotMatch(workflow, /continue-on-error|paths-ignore:|paths:/u);
});

test("required aggregate rejects failed, cancelled, skipped and missing jobs", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const aggregate = workflow.split("\n  validate:\n")[1];
  assert.match(aggregate, /if: \$\{\{ always\(\) \}\}/u);
  const script = aggregate
    .split("run: |\n")[1]
    .split("\n")
    .map((line) => line.replace(/^ {10}/u, ""))
    .join("\n");
  const jobs = ["CHECKS", "UNIT", "DATABASE", "WORKER", "E2E"];
  const success = {
    CHANGES: "success",
    DOCS: "skipped",
    RUN_TESTS: "true",
    ...Object.fromEntries(jobs.map((job) => [job, "success"])),
  };
  assert.equal(
    spawnSync("sh", ["-eu", "-c", script], { env: success }).status,
    0,
  );
  for (const result of ["success", "failure", "cancelled", ""]) {
    assert.notEqual(
      spawnSync("sh", ["-eu", "-c", script], {
        env: { ...success, DOCS: result },
      }).status,
      0,
    );
  }
  for (const job of jobs) {
    assert.ok(
      aggregate.includes(
        job + ": ${{ needs." + job.toLowerCase() + ".result }}",
      ),
    );
    for (const result of ["failure", "cancelled", "skipped", ""]) {
      assert.notEqual(
        spawnSync("sh", ["-eu", "-c", script], {
          env: { ...success, [job]: result },
        }).status,
        0,
        `${job}=${result} must block`,
      );
    }
  }
});

test("documentation classification is complete and conservative", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const script = workflow
    .split("script: |\n")[1]
    ?.split(/\n {2}[a-z]+:/u)[0]
    .split("\n")
    .map((line) => line.replace(/^ {12}/u, ""))
    .join("\n");
  assert.ok(script, "classification must run before jobs");
  const compareFiles = (files) =>
    files.map((file) => ({ status: "modified", ...file }));
  const classify = async (
    files,
    {
      count = files.length,
      error,
      mergedFiles = files,
      parents = ["event-base", "event-head"],
    } = {},
  ) => {
    let output;
    const AsyncFunction = Object.getPrototypeOf(
      async function () {},
    ).constructor;
    await new AsyncFunction("github", "context", "core", script)(
      {
        rest: {
          git: {
            getCommit: async ({ commit_sha }) => {
              assert.equal(commit_sha, "event-merge");
              return { data: { parents: parents.map((sha) => ({ sha })) } };
            },
          },
          repos: {
            compareCommitsWithBasehead: async ({ basehead, per_page }) => {
              assert.equal(per_page, 1);
              if (error) throw error;
              if (basehead === "event-base...event-head")
                return { data: { files: compareFiles(files) } };
              assert.equal(basehead, "event-base...event-merge");
              return { data: { files: compareFiles(mergedFiles) } };
            },
          },
        },
      },
      {
        repo: {},
        sha: "event-merge",
        payload: {
          pull_request: {
            number: 1,
            changed_files: count,
            base: { sha: "event-base" },
            head: { sha: "event-head" },
          },
        },
      },
      {
        setOutput: (name, value) => {
          assert.equal(name, "run-tests");
          output = String(value);
        },
      },
    );
    return output;
  };
  const cases = [
    { files: [{ filename: "README.md" }], full: false },
    { files: [{ filename: "README.zh-CN.md" }], full: false },
    { files: [{ filename: "GLOSSARY.md" }], full: false },
    { files: [{ filename: "README.md", status: undefined }], full: true },
    { files: [{ filename: "README.md", status: "unrecognized" }], full: true },
    {
      files: [{ filename: "docs/database.md", status: "removed" }],
      full: false,
    },
    {
      files: [
        {
          filename: "docs/new.md",
          previous_filename: "docs/nested/guide.md",
          status: "renamed",
        },
      ],
      full: false,
    },
    {
      files: [
        {
          filename: "docs/new.md",
          previous_filename: "src/content/blog/old.md",
          status: "renamed",
        },
      ],
      full: true,
    },
    { files: [{ filename: "docs/new.md", status: "renamed" }], full: true },
    {
      files: [
        {
          filename: "src/content/blog/new.md",
          previous_filename: "docs/old.md",
          status: "renamed",
        },
      ],
      full: true,
    },
    {
      files: [{ filename: "docs/old.md" }, { filename: "docs/old.md" }],
      full: true,
    },
    {
      files: [{ filename: "docs/guide.md" }, { filename: "pnpm-lock.yaml" }],
      full: true,
    },
    {
      files: [
        { filename: "docs/guide.md" },
        {
          filename: "scripts/init.mjs",
          previous_filename: "scripts/init-worktree.mjs",
          status: "renamed",
        },
      ],
      full: true,
    },
    ...["AGENTS.md", "LESSONS.md"].map((filename) => ({
      files: [{ filename }],
      full: false,
    })),
    ...[
      "README.es.md",
      "src/page.md",
      "src/content/blog/guide.md",
      "docs/schema.json",
      "pnpm-lock.yaml",
      "package.json",
      "pnpm-workspace.yaml",
      ".github/workflows/ci.yml",
      "scripts/check-doc-links.mjs",
      "wrangler.jsonc",
      "public/locales/en/common.json",
      "migrations/0001.sql",
      "unknown",
      "docs/run.mjs",
    ].map((filename) => ({ files: [{ filename }], full: true })),
  ];
  for (const { files, full } of cases) {
    assert.equal(await classify(files), String(full), JSON.stringify(files));
  }
  assert.equal(await classify([]), "true");
  assert.equal(
    await classify(
      Array.from({ length: 300 }, (_, i) => ({ filename: `docs/${i}.md` })),
    ),
    "true",
  );
  const docs = [{ filename: "docs/guide.md" }];
  assert.equal(await classify(docs, { count: 3001 }), "true");
  assert.equal(
    await classify(docs, { parents: ["older-base", "event-head"] }),
    "true",
  );
  assert.equal(
    await classify(docs, {
      mergedFiles: [{ filename: "src/content/blog/guide.md" }],
    }),
    "true",
  );
  assert.equal(await classify(docs, { mergedFiles: [] }), "true");
  await assert.rejects(
    classify([], { count: 1, error: new Error("Compare API unavailable") }),
    /Compare API unavailable/u,
  );
});

test("documentation aggregate accepts only intentional skips", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const aggregate = workflow.split("\n  validate:\n")[1];
  const script = aggregate
    .split("run: |\n")[1]
    .split("\n")
    .map((line) => line.replace(/^ {10}/u, ""))
    .join("\n");
  const jobs = ["CHECKS", "UNIT", "DATABASE", "WORKER", "E2E"];
  const env = {
    CHANGES: "success",
    DOCS: "success",
    RUN_TESTS: "false",
    ...Object.fromEntries(jobs.map((job) => [job, "skipped"])),
  };
  const run = (override = {}) =>
    spawnSync("sh", ["-eu", "-c", script], { env: { ...env, ...override } })
      .status;
  assert.equal(run(), 0);
  for (const result of ["failure", "cancelled", "skipped", ""])
    assert.notEqual(run({ CHANGES: result }), 0);
  for (const result of ["failure", "cancelled", "skipped", ""])
    assert.notEqual(run({ DOCS: result }), 0);
  for (const result of ["", "invalid"])
    assert.notEqual(run({ RUN_TESTS: result }), 0);
  for (const job of jobs)
    for (const result of ["failure", "cancelled", "success", ""])
      assert.notEqual(run({ [job]: result }), 0);
});

test("only superseded PR runs are cancelled and independent jobs stay parallel", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  assert.ok(
    workflow.includes(
      "group: ci-${{ github.workflow }}-${{ github.event.pull_request.number || github.run_id }}",
    ),
  );
  assert.ok(
    workflow.includes(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    ),
  );
  for (const job of ["checks", "unit", "database", "worker", "e2e"]) {
    const block = workflow
      .split(`\n  ${job}:\n`)[1]
      .split(/\n {2}[a-z0-9]+:\n/u)[0];
    assert.match(
      block,
      /needs: changes\n {4}if: needs.changes.outputs.run-tests == 'true'/u,
    );
    assert.equal((block.match(/needs:/gu) ?? []).length, 1);
  }
});

test("both CI paths scan the repository links once, without app dependencies on the fast path", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const docs = workflow.split("\n  docs:\n")[1]?.split(/\n {2}[a-z]+:/u)[0];
  assert.ok(docs, "missing documentation job");
  assert.match(
    docs,
    /needs: changes\n {4}if: needs.changes.outputs.run-tests == 'false'/u,
  );
  const checks = workflow.split("\n  checks:\n")[1]?.split(/\n {2}[a-z]+:/u)[0];
  assert.ok(checks, "missing application checks job");
  const scan = /^ {8}run: node scripts\/check-doc-links\.mjs$/gmu;
  assert.equal([...docs.matchAll(scan)].length, 1, "fast path must scan once");
  assert.equal(
    [...checks.matchAll(scan)].length,
    1,
    "full path must scan once",
  );
  assert.equal(
    [...workflow.matchAll(scan)].length,
    2,
    "only one job on each path scans",
  );
  assert.doesNotMatch(docs, /pnpm|npm install|cache:|wrangler|playwright/u);
  assert.match(workflow, /DOCS: \$\{\{ needs.docs.result \}\}/u);
});

test("link checker fails for removed targets, renames and removed heading anchors in surviving Markdown", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "gomate-doc-links-"));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const script = fileURLToPath(
    new URL("./check-doc-links.mjs", import.meta.url),
  );
  const run = () =>
    spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
  git("init", "--quiet");
  await mkdir(join(cwd, "docs"));
  await writeFile(
    join(cwd, "README.md"),
    [
      "# Guide",
      "[介绍](docs/参考.md#快速开始)",
      "<a href='docs/参考.md#快速开始-1'>Second section</a>",
      "[extra]: <docs/file with spaces.md#secondary-heading>",
      "See [extra].",
      "[multiline](",
      "  docs/参考.md#快速开始",
      ")",
      "[remote](https://example.org/missing)",
      "`[example](missing.md)`",
      "```md",
      "[example](missing.md)",
      "```",
    ].join("\n"),
  );
  await writeFile(join(cwd, "docs", "参考.md"), "# 快速开始\n\n## 快速开始\n");
  await writeFile(
    join(cwd, "docs", "file with spaces.md"),
    "Secondary heading\n-----------------\n",
  );
  git("add", ".");
  const initial = run();
  assert.equal(initial.status, 0, initial.stderr);
  await writeFile(join(cwd, "docs", "参考.md"), "# 快速开始\n");
  git("add", ".");
  let result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /README\.md:3:.*快速开始-1/u);
  git("mv", "docs/参考.md", "docs/新名称.md");
  git("rm", "-f", "--", "docs/file with spaces.md");
  result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /README\.md:2:.*docs\/参考\.md/u);
  assert.match(result.stderr, /README\.md:4:.*docs\/file with spaces\.md/u);
  assert.match(result.stderr, /README\.md:6:.*docs\/参考\.md/u);
});

test("a source rename breaks existing documentation within the full checks job", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "gomate-source-link-"));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const workflow = await readFile(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const checks = workflow.split("\n  checks:\n")[1]?.split(/\n {2}[a-z]+:/u)[0];
  const scriptPath = /^ {8}run: node (scripts\/check-doc-links\.mjs)$/mu.exec(
    checks,
  )?.[1];
  assert.ok(scriptPath, "the full job must run the link checker");
  const script = fileURLToPath(new URL(`../${scriptPath}`, import.meta.url));
  const run = () =>
    spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
  git("init", "--quiet");
  await mkdir(join(cwd, "scripts"));
  await mkdir(join(cwd, "docs"));
  await writeFile(join(cwd, "scripts", "init-worktree.mjs"), "");
  await writeFile(
    join(cwd, "docs", "local-dev.md"),
    "[Initialize](../scripts/init-worktree.mjs)\n",
  );
  git("add", ".");
  assert.equal(run().status, 0);
  git("mv", "scripts/init-worktree.mjs", "scripts/init.mjs");
  const broken = run();
  assert.equal(broken.status, 1);
  assert.match(
    broken.stderr,
    /docs\/local-dev\.md:1:.*scripts\/init-worktree\.mjs/u,
  );
});

test("link checker follows repository-root and HTML anchors without inspecting Markdown examples", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "gomate-doc-links-"));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const script = fileURLToPath(
    new URL("./check-doc-links.mjs", import.meta.url),
  );
  const run = () =>
    spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
  git("init", "--quiet");
  const source = [
    "## The _Guide_",
    "[Markdown heading](#the-guide)",
    '<a id = "custom"></a>',
    "[HTML anchor](#custom)",
    "See [^example].",
    "[^example]: This is a footnote.",
    "",
    "Example:",
    "",
    "    [not rendered](missing.md)",
    "---",
    "",
    "> ```md",
    "> [not rendered](missing.md)",
    "> ```",
    "",
    "\\[escaped](missing.md)",
    "",
    "```html",
    "<!-- deliberately unclosed inside a code block",
    "```",
    "",
    "<!-- unrelated comment -->",
    "",
    "- ```md",
    "  [list example](missing.md)",
    "  ```",
    "",
    "The syntax for opening a comment is `<!--`.",
    'Example markup: `<a id="removed"></a>`.',
  ];
  await writeFile(join(cwd, "README.md"), source.join("\n"));
  git("add", ".");
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  source.splice(
    -1,
    0,
    "[root link](/docs/missing.md)",
    "<a href=docs/missing-html.md>Broken HTML link</a>",
    "> [reference][guide]",
    ">",
    "> [guide]: docs/missing-reference.md",
  );
  source.push(
    "",
    "[removed anchor](#removed)",
    "",
    "- Read this first.",
    "",
    "    [missing from list](docs/missing-list.md)",
  );
  await writeFile(join(cwd, "README.md"), source.join("\n"));
  const broken = run();
  assert.equal(broken.status, 1);
  for (const name of [
    "/docs/missing.md",
    "docs/missing-html.md",
    "docs/missing-reference.md",
    "#removed",
    "docs/missing-list.md",
  ])
    assert.ok(broken.stderr.includes(name), name);
});
