/**
 * Offline showcase fixture for `test/poster-export-native.test.tsx`: drives the
 * native poster export host (`packages/app/src/poster/poster-export-native.ts`) with
 * injected fake native dependencies across all platforms and prints which cases
 * failed. No real photo library, share sheet, clipboard or filesystem is used.
 */

import { mount, signal, Text, View } from "nsh";
import { createNativePosterExportHost } from "@gomate/app/native";

type HostDeps = Parameters<typeof createNativePosterExportHost>[0];
type ShareContent = Parameters<NonNullable<HostDeps["share"]>>[0];
type ShareResult = Awaited<ReturnType<NonNullable<HostDeps["share"]>>>;
type ActionResult = { ok: boolean; message?: string };

interface Artifact {
  dataUrl: string;
  bytes: Uint8Array;
  fileName: string;
}

const PNG_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==";
const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function artifact(overrides: Partial<Artifact> = {}): Artifact {
  return {
    dataUrl: PNG_URL,
    bytes: PNG_BYTES.slice(),
    fileName: "gomate-activity-act-1-poster.png",
    ...overrides,
  };
}

function codedError(code: string, message = code): Error {
  return Object.assign(new Error(message), { code });
}

interface SetupOptions {
  dataDir?: string | null;
  clipboard?: boolean;
  share?: boolean;
  album?: boolean;
  mkdir?: (path: string, options?: { recursive?: boolean } | null) => Promise<void>;
  writeFile?: (path: string, data: Uint8Array) => Promise<void>;
  shareImpl?: (content: ShareContent) => Promise<ShareResult>;
  clipboardImpl?: (src: string) => Promise<void>;
  albumImpl?: (dataUrl: string, fileName: string) => Promise<void>;
}

function setup(platformOs: string, options: SetupOptions = {}) {
  const log = {
    mkdirs: [] as { path: string; recursive: boolean }[],
    writes: [] as { path: string; byteLength: number; firstBytes: number[] }[],
    shares: [] as ShareContent[],
    clipboardCalls: [] as string[],
    albumCalls: [] as { dataUrl: string; fileName: string }[],
  };
  const deps: HostDeps = {
    platformOs,
    dataDir: options.dataDir === undefined ? "/data/app" : options.dataDir,
    mkdir: async (path, opts) => {
      log.mkdirs.push({ path, recursive: opts?.recursive === true });
      if (options.mkdir) await options.mkdir(path, opts);
    },
    writeFile: async (path, data) => {
      log.writes.push({
        path,
        byteLength: data.length,
        firstBytes: Array.from(data.slice(0, 4)),
      });
      if (options.writeFile) await options.writeFile(path, data);
    },
  };
  if (options.share !== false) {
    deps.share = async (content) => {
      log.shares.push(content);
      if (options.shareImpl) return await options.shareImpl(content);
      return { action: "shared", target: "mail" };
    };
  }
  if (options.clipboard !== false) {
    deps.clipboardWriteImage = async (src) => {
      log.clipboardCalls.push(src);
      if (options.clipboardImpl) await options.clipboardImpl(src);
    };
  }
  if (options.album !== false) {
    deps.saveToAlbum = async (dataUrl, fileName) => {
      log.albumCalls.push({ dataUrl, fileName });
      if (options.albumImpl) await options.albumImpl(dataUrl, fileName);
    };
  }
  return { log, host: createNativePosterExportHost(deps) };
}

function check(condition: boolean, detail: string): void {
  if (!condition) throw new Error(detail);
}

function checkEqual(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function checkOk(result: ActionResult, message: string | undefined, label: string): void {
  check(result.ok === true, `${label}: expected ok, got ${JSON.stringify(result)}`);
  if (message !== undefined) checkEqual(result.message, message, `${label} message`);
}

function checkFail(result: ActionResult, message: string, label: string): void {
  check(result.ok === false, `${label}: expected failure, got ${JSON.stringify(result)}`);
  checkEqual(result.message, message, `${label} message`);
}

const EXPORT_PATH = "/data/app/exports/gomate-activity-act-1-poster.png";

async function capabilitiesCase(): Promise<void> {
  const rows: { os: string; clipboard: boolean; expected: boolean[] }[] = [
    { os: "ios", clipboard: true, expected: [true, true, true] },
    { os: "ios", clipboard: false, expected: [true, true, false] },
    { os: "android", clipboard: true, expected: [true, true, false] },
    { os: "android", clipboard: false, expected: [true, true, false] },
    { os: "linux", clipboard: true, expected: [false, false, false] },
    { os: "web", clipboard: true, expected: [false, false, false] },
  ];
  for (const row of rows) {
    const { host } = setup(row.os, { clipboard: row.clipboard });
    const caps = host.capabilities;
    check(caps !== undefined, `missing capabilities for ${row.os}`);
    if (!caps) continue;
    checkEqual(
      [caps.save, caps.share, caps.copy],
      row.expected,
      `capabilities ${row.os}/${row.clipboard}`,
    );
  }
}

async function albumSaveCase(): Promise<void> {
  const filenames: [string, string][] = [
    ["gomate-activity-act-1-poster.png", "gomate-activity-act-1-poster.png"],
    ["../../secret.png", "secret.png"],
    ["a/b/c.png", "c.png"],
    ["poster", "poster.png"],
    ["..", "gomate-poster.png"],
    ["../../../", "gomate-poster.png"],
    ["海报.png", "png.png"],
    ["../海报 bad name.PNG", "bad-name.PNG"],
    [`${"a".repeat(200)}.png`, `${"a".repeat(116)}.png`],
  ];
  for (const [input, expected] of filenames) {
    for (const os of ["ios", "android"]) {
      const { host, log } = setup(os);
      const result = await host.save(artifact({ fileName: input }));
      checkOk(result, "已保存到相册", `${os} save ${input}`);
      checkEqual(log.albumCalls.length, 1, `${os} album calls`);
      checkEqual(log.albumCalls[0]?.fileName, expected, `${os} sanitized ${input}`);
      check(log.albumCalls[0]?.dataUrl === PNG_URL, `${os} album data url`);
      check(log.mkdirs.length === 0, `${os} save must not mkdir`);
      check(log.writes.length === 0, `${os} save must not write files`);
    }
  }
  const { host, log } = setup("ios", { album: false });
  checkFail(await host.save(artifact()), "当前设备不支持保存到相册", "missing album dep");
  checkEqual(log.writes.length, 0, "missing album dep writes");
}

async function albumErrorCase(): Promise<void> {
  const cases: { os: string; error: Error; message: string }[] = [
    {
      os: "ios",
      error: codedError("permission-denied", "permission-denied: photo library access was denied"),
      message: "没有相册权限，请在系统设置中允许 GoMate 添加照片",
    },
    {
      os: "ios",
      error: codedError("invalid-image", "invalid-image: not a PNG"),
      message: "海报图片无效，请重新生成",
    },
    {
      os: "ios",
      error: codedError("invalid-filename", "invalid-filename: bad"),
      message: "海报文件名无效，请重新生成",
    },
    {
      os: "ios",
      error: codedError("timeout", "timeout: waiting for permission"),
      message: "等待相册权限超时，请重试",
    },
    {
      os: "ios",
      error: new Error("boom"),
      message: "保存到相册失败，请稍后重试",
    },
    {
      os: "android",
      error: codedError(
        "permission-denied",
        "permission-denied: storage permission is required on Android 9 and older",
      ),
      message: "没有存储权限，无法保存到相册，请在系统设置中授予存储权限",
    },
    {
      os: "android",
      error: codedError("unsupported-platform", "unsupported-platform: requires Android 10"),
      message: "当前系统版本不支持保存到相册（需 Android 10 或更高版本）",
    },
    {
      os: "android",
      error: new Error("boom"),
      message: "保存到相册失败，请稍后重试",
    },
    {
      os: "ios",
      error: codedError("unsupported-platform", "unsupported-platform: no album"),
      message: "当前设备不支持保存到相册",
    },
  ];
  for (const row of cases) {
    const { host, log } = setup(row.os, {
      albumImpl: async () => {
        throw row.error;
      },
    });
    const result = await host.save(artifact());
    checkFail(result, row.message, `${row.os} album error ${row.error.message}`);
    checkEqual(log.albumCalls.length, 1, `${row.os} album attempted`);
  }
}

async function androidCopyCase(): Promise<void> {
  const { host, log } = setup("android");
  const result = await host.copy(artifact());
  checkFail(result, "当前设备不支持复制图片", "android copy capability");
  checkEqual(log.clipboardCalls.length, 0, "android copy must not call clipboard");
  checkEqual(host.capabilities?.copy, false, "android copy capability false");
}

async function shareCase(): Promise<void> {
  for (const os of ["ios", "android"]) {
    const { host, log } = setup(os);
    const result = await host.share(artifact(), "一起来南头古城散步");
    checkOk(result, undefined, `${os} share`);
    checkEqual(log.mkdirs, [{ path: "/data/app/exports", recursive: true }], `${os} share mkdir`);
    checkEqual(log.writes[0]?.path, EXPORT_PATH, `${os} share write path`);
    checkEqual(log.writes.length, 1, `${os} share write count`);
    checkEqual(log.shares.length, 1, `${os} share calls`);
    checkEqual(log.shares[0]?.files, [EXPORT_PATH], `${os} share files`);
    checkEqual(log.shares[0]?.text, "一起来南头古城散步", `${os} share text`);
  }
  const { host, log } = setup("ios", {
    shareImpl: async () => ({ action: "dismissed", target: null }),
  });
  checkOk(await host.share(artifact(), "文案"), undefined, "dismissed share");
  checkEqual(log.shares.length, 1, "dismissed share called");

  const { host: emptyTextHost, log: emptyTextLog } = setup("ios");
  checkOk(await emptyTextHost.share(artifact(), ""), undefined, "empty text share");
  checkEqual(emptyTextLog.shares[0]?.files, [EXPORT_PATH], "empty text files");
  check(
    emptyTextLog.shares[0] !== undefined && !("text" in (emptyTextLog.shares[0] as object)),
    "empty text should be omitted from share content",
  );

  const { host: slashHost, log: slashLog } = setup("ios", { dataDir: "/data/app/" });
  checkOk(await slashHost.share(artifact(), "文案"), undefined, "trailing slash share");
  checkEqual(slashLog.mkdirs, [{ path: "/data/app/exports", recursive: true }], "slash mkdir");
  checkEqual(slashLog.shares[0]?.files, [EXPORT_PATH], "slash share path");

  const { host: missingShareHost, log: missingShareLog } = setup("ios", { share: false });
  checkFail(
    await missingShareHost.share(artifact(), "文案"),
    "当前设备不支持系统分享",
    "missing share dep",
  );
  check(missingShareLog.writes.length === 0, "missing share dep must not write");
}

async function shareErrorCase(): Promise<void> {
  const cases: { options: SetupOptions; message: string; callsShare: boolean }[] = [
    {
      options: {
        shareImpl: async () => {
          throw codedError("ERR_ACCESS_DENIED", "share denied");
        },
      },
      message: "没有分享权限，无法分享海报，请检查系统设置",
      callsShare: true,
    },
    {
      options: {
        shareImpl: async () => {
          throw codedError("ERR_FEATURE_UNAVAILABLE_ON_PLATFORM", "unavailable");
        },
      },
      message: "当前设备不支持系统分享",
      callsShare: true,
    },
    {
      options: {
        shareImpl: async () => {
          throw new Error("boom");
        },
      },
      message: "分享海报失败，请稍后重试",
      callsShare: true,
    },
  ];
  for (const row of cases) {
    const { host, log } = setup("ios", row.options);
    checkFail(await host.share(artifact(), "文案"), row.message, `share error ${row.message}`);
    checkEqual(log.shares.length, row.callsShare ? 1 : 0, `share error callsShare ${row.message}`);
  }
}

async function shareInputErrorCase(): Promise<void> {
  const { host: emptyHost, log: emptyLog } = setup("ios");
  checkFail(
    await emptyHost.share(artifact({ bytes: new Uint8Array(0) }), "文案"),
    "海报图片无效，请重新生成",
    "empty bytes share",
  );
  check(emptyLog.mkdirs.length === 0, "empty bytes must not mkdir");
  check(emptyLog.writes.length === 0, "empty bytes must not write");

  const big = artifact({ bytes: new Uint8Array(8 * 1024 * 1024 + 1) });
  const { host: bigHost, log: bigLog } = setup("ios");
  checkFail(await bigHost.share(big, "文案"), "海报文件过大，无法保存或分享", "oversize share");
  check(bigLog.mkdirs.length === 0, "oversize must not mkdir");
  check(bigLog.writes.length === 0, "oversize must not write");
}

async function unsupportedPlatformCase(): Promise<void> {
  const { host, log } = setup("linux");
  checkFail(await host.save(artifact()), "当前设备不支持保存海报", "linux save");
  checkFail(await host.share(artifact(), "文案"), "当前设备不支持系统分享", "linux share");
  checkFail(await host.copy(artifact()), "当前设备不支持复制图片", "linux copy");
  check(
    log.mkdirs.length === 0 && log.writes.length === 0 && log.shares.length === 0,
    "linux side effects",
  );
  check(log.clipboardCalls.length === 0, "linux clipboard side effects");
}

function posterExportShowcase() {
  const output = signal("pending");
  void (async () => {
    const failures: { name: string; error: string }[] = [];
    let total = 0;
    const cases: [string, () => Promise<void>][] = [
      ["capabilities", capabilitiesCase],
      ["album save", albumSaveCase],
      ["album errors", albumErrorCase],
      ["android copy disabled", androidCopyCase],
      ["share", shareCase],
      ["share errors", shareErrorCase],
      ["share input errors", shareInputErrorCase],
      ["unsupported platform", unsupportedPlatformCase],
    ];
    for (const [name, run] of cases) {
      total += 1;
      try {
        await run();
      } catch (error) {
        failures.push({
          name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    output.set(JSON.stringify({ done: true, total, failures }));
  })();
  return (
    <View>
      <Text testID="poster-export-native-result">{output()}</Text>
    </View>
  );
}

mount(posterExportShowcase);
