import "./trpc-fixture";
import { expect, test } from "nsh/test";
import { openDeterministic as open } from "./test-fixtures";
import { guestColorsForTheme } from "@gomate/app/appearance";
import {
  OFF_CAMPAIGN_NOW,
  ORIGIN,
  SESSION_USER,
  appearanceProfile,
  baseShell,
  makeActivity,
  makePlace,
  type Net,
} from "./test-fixtures";

const FESTIVE_TIME = Date.parse("2026-12-25T04:00:00.000Z"); // Beijing 12:00

function baseNet(session: unknown = null): Net {
  return baseShell(
    {
      "GET */v1/me": { status: 200, body: appearanceProfile() },
      "GET */v1/locations?*": {
        status: 200,
        body: {
          items: [
            makePlace("loc-1", { name: "南头古城" }),
            makePlace("loc-2", { name: "深圳湾公园" }),
          ],
          next_cursor: null,
        },
      },
      "GET */v1/activities?*": {
        status: 200,
        body: {
          items: [
            makeActivity({ id: "act-1" }),
            makeActivity({ id: "act-2", title: "深圳湾日落骑行" }),
          ],
          next_cursor: null,
        },
      },
    },
    { session: session === null ? null : { user: session } },
  ) as Net;
}

async function launch(
  start: string,
  network: Net,
  options: {
    width?: number;
    height?: number;
    build?: string;
    reducedMotion?: boolean;
    now?: number;
    storage?: Record<string, string>;
  } = {},
) {
  return open("./app-test-entry.tsx", {
    platform: "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: {
      handlers: { "web.build": options.build ?? "" },
      params: { api_base: ORIGIN, start, now: options.now ?? OFF_CAMPAIGN_NOW },
    },
    network,
    reducedMotion: options.reducedMotion ?? false,
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
}

type TestApp = Awaited<ReturnType<typeof launch>>;

function colorMatches(actual: string | null | undefined, expected: string): boolean {
  const value = (actual ?? "").trim().toLowerCase();
  const target = expected.toLowerCase();
  return value === target || value === `${target}ff`;
}

function hasText(app: TestApp, value: string): boolean {
  return app.texts().some((text) => text.includes(value));
}

function expectTexts(app: TestApp): void {
  const expected = [
    "关于 GoMate",
    "GoMate 是一个地点组队平台，把值得去的地方、明确的安排和合拍的同行者放在一起。",
    "HOW IT WORKS",
    "三步，把周末安排上",
    "发现地点",
    "先看看城里和周边有哪些值得去的地方。",
    "发起或加入活动",
    "选一场合适的活动加入，也可以自己发起。",
    "和同行者一起出发",
    "把集合安排说清楚，和合拍的人一起出发。",
    "KEEP IN TOUCH",
    "一起把出发变得更简单",
    "产品反馈、地点纠错或合作建议，欢迎来信。",
    "GoMate 提供地点与约伴工具，不是旅行社或救援服务。出发前请自行核实天气、交通和场地情况。",
    "hi@gomate.live",
    "© 2026 GoMate 版权所有",
    "回到顶部",
  ];
  for (const text of expected) {
    expect(hasText(app, text)).toBe(true);
  }
}

test("about shows the version of the loaded Web build", async () => {
  const build = "Web 0.1.0-rc.1 · 01234567";
  const app = await launch("/about", baseNet(), { width: 320, build });
  await app.waitFor("id:about-web-version");
  expect(hasText(app, build)).toBe(true);
});

test("about page renders all sections in narrow and wide layouts", async () => {
  const narrow = await launch("/about", baseNet(), { width: 390, height: 844 });
  await narrow.waitFor("id:about-page");
  await narrow.waitFor("id:about-scroll");
  expectTexts(narrow);
  expect(narrow.shows("id:about-back-home")).toBe(true);
  expect(narrow.shows("id:about-login")).toBe(true);
  expect(narrow.shows("id:about-register")).toBe(false);
  expect(narrow.shows("id:about-topbar-tag")).toBe(false);
  expect(narrow.shows("id:about-email")).toBe(true);
  expect(narrow.shows("id:about-back-to-top")).toBe(true);
  expect(narrow.shows("id:festive-snow-drift-about")).toBe(false);
  const narrowH1 = narrow.accessibility("id:about-hero-title");
  expect(narrowH1?.level).toBe(1);
  expect(narrowH1?.name ?? "").toContain("让想去的地方，");
  expect(narrowH1?.name ?? "").toContain("变成一起出发。");
  expect(narrow.layout("id:about-hero-title")?.height).toBe(84);
  expect(narrow.layout("id:about-topbar")?.height).toBe(64);

  const nStep1 = narrow.layout("id:about-step-1");
  const nStep2 = narrow.layout("id:about-step-2");
  const nStep3 = narrow.layout("id:about-step-3");
  if (!nStep1 || !nStep2 || !nStep3) {
    throw new Error("narrow about cards missing");
  }
  expect(Math.abs(nStep1.x - nStep2.x)).toBeLessThan(1);
  expect(nStep2.y).toBeGreaterThan(nStep1.y + nStep1.height);
  expect(nStep3.y).toBeGreaterThan(nStep2.y + nStep2.height);
  expect(nStep1.width).toBeGreaterThan(300);
  expect(narrow.shows("id:about-feature-1")).toBe(false);
  expect(narrow.shows("id:about-principle-1")).toBe(false);
  expect(narrow.shows("id:about-warning")).toBe(false);
  const nBackTop = narrow.layout("id:about-back-to-top");
  const nCopy = narrow.layout("id:about-footer-copy");
  if (!nBackTop || !nCopy) throw new Error("narrow about footer missing");
  expect(nBackTop.x + nBackTop.width).toBeLessThanOrEqual(390);
  expect(nCopy.x + nCopy.width).toBeLessThanOrEqual(390);
  expect(nBackTop.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(nBackTop.y + nBackTop.height / 2 - (nCopy.y + nCopy.height / 2))).toBeLessThan(2);

  const wide = await launch("/about", baseNet(), { width: 1280, height: 900 });
  await wide.waitFor("id:about-page");
  await wide.waitFor("id:about-scroll");
  expectTexts(wide);
  expect(wide.shows("id:about-login")).toBe(true);
  expect(wide.shows("id:about-register")).toBe(true);
  expect(wide.shows("id:about-topbar-tag")).toBe(true);
  expect(wide.layout("id:about-hero-title")?.height).toBe(136);
  expect(wide.layout("id:about-topbar")?.height).toBe(78);

  const wStep1 = wide.layout("id:about-step-1");
  const wStep2 = wide.layout("id:about-step-2");
  const wStep3 = wide.layout("id:about-step-3");
  const wContact = wide.layout("id:about-contact");
  const wEmail = wide.layout("id:about-email");
  if (!wStep1 || !wStep2 || !wStep3 || !wContact || !wEmail) {
    throw new Error("wide about cards missing");
  }
  expect(Math.abs(wStep1.y - wStep2.y)).toBeLessThan(1);
  expect(Math.abs(wStep2.y - wStep3.y)).toBeLessThan(1);
  expect(wStep3.x).toBeGreaterThan(wStep2.x + wStep2.width);
  expect(Math.abs(wStep1.width - wStep2.width)).toBeLessThan(2);
  expect(wide.shows("id:about-feature-1")).toBe(false);
  expect(wide.shows("id:about-principle-1")).toBe(false);
  expect(wide.shows("id:about-warning")).toBe(false);
  expect(wStep1.x).toBeGreaterThanOrEqual(0);
  expect(wStep3.x + wStep3.width).toBeLessThanOrEqual(1280);
  expect(wEmail.x).toBeGreaterThan(wContact.x + wContact.width / 2);
  expect(wEmail.y).toBeGreaterThanOrEqual(wContact.y);
  expect(wEmail.y + wEmail.height).toBeLessThanOrEqual(wContact.y + wContact.height);
  expect(wide.shows("id:app-shell")).toBe(false);
  expect(wide.shows("id:guest-home")).toBe(false);
});

test("about page tokens follow a dark theme", async () => {
  const dark = guestColorsForTheme("forest", "dark");
  const app = await launch("/about", baseNet(), {
    storage: {
      "gm:appearance": JSON.stringify({
        theme: "forest",
        mode: "dark",
        festive_decorations: true,
      }),
    },
  });
  await app.waitFor("id:about-page");
  expect(colorMatches(app.viewStyle("id:about-page")?.backgroundColor, dark.bg)).toBe(true);
  expect(colorMatches(app.viewStyle("id:about-contact")?.backgroundColor, dark.amberSoft)).toBe(
    true,
  );
  expect(colorMatches(app.viewStyle("id:about-contact")?.borderColors?.[0], dark.amberBorder)).toBe(
    true,
  );
  expect(
    colorMatches(
      app.spanStyle("id:about-footer-copy >> text:© 2026 GoMate 版权所有").color,
      dark.muted,
    ),
  ).toBe(true);
});

test("about email button opens a mailto link", async () => {
  const app = await launch("/about", baseNet());
  await app.waitFor("id:about-email");
  await app.press("id:about-email");
  await app.waitUntil(() => app.openedUrls().length === 1);
  expect(app.openedUrls()).toEqual(["mailto:hi@gomate.live"]);
});

test("about back-to-top scrolls back to the top, also with reduced motion", async () => {
  const app = await launch("/about", baseNet(), { width: 390, height: 844 });
  await app.waitFor("id:about-page");
  await app.waitFor("id:about-scroll");
  const hero = app.layout("id:about-hero-title");
  if (!hero) throw new Error("about hero missing");
  await app.scroll("id:about-scroll", 5000);
  await app.waitUntil(() => {
    const current = app.layout("id:about-hero-title");
    return current !== null && current.y < hero.y;
  });
  const backTop = app.layout("id:about-back-to-top");
  expect(backTop).not.toBeNull();
  expect(backTop?.clipped).toBe(false);
  await app.press("id:about-back-to-top");
  await app.waitUntil(() => {
    const current = app.layout("id:about-hero-title");
    return current !== null && Math.abs(current.y - hero.y) < 1;
  });

  const reduced = await launch("/about", baseNet(), {
    width: 390,
    height: 844,
    reducedMotion: true,
  });
  await reduced.waitFor("id:about-page");
  await reduced.waitFor("id:about-scroll");
  const startHero = reduced.layout("id:about-hero-title");
  if (!startHero) throw new Error("about hero missing");
  await reduced.scroll("id:about-scroll", 5000);
  await reduced.waitUntil(() => {
    const current = reduced.layout("id:about-hero-title");
    return current !== null && current.y < startHero.y;
  });
  await reduced.press("id:about-back-to-top");
  const back = reduced.layout("id:about-hero-title");
  expect(Math.abs((back?.y ?? -1) - startHero.y)).toBeLessThan(1);
});

test("wide guest footer about link opens /about and back returns home", async () => {
  const app = await launch("/", baseNet(), { width: 1280, height: 900 });
  await app.waitFor("id:guest-home-wide");
  await app.waitFor("id:guest-footer");
  await app.scroll("id:guest-scroll", 5000);
  await app.waitUntil(() => {
    const link = app.layout("id:guest-about-link");
    return link !== null && !link.clipped;
  });
  await app.press("id:guest-about-link");
  await app.waitFor("id:about-page");
  expect(app.shows("id:guest-home")).toBe(false);
  await app.press("id:about-back-home");
  await app.waitFor("id:guest-home-wide");
  expect(app.shows("id:about-page")).toBe(false);

  await app.scroll("id:guest-scroll", 5000);
  await app.waitUntil(() => {
    const link = app.layout("id:guest-about-link");
    return link !== null && !link.clipped;
  });
  await app.press("id:guest-about-link");
  await app.waitFor("id:about-page");
  await app.press("id:about-brand-home");
  await app.waitFor("id:guest-home-wide");
});

test("about login and register entries open the login page", async () => {
  const wide = await launch("/about", baseNet(), { width: 1280, height: 900 });
  await wide.waitFor("id:about-login");
  await wide.press("id:about-login");
  await wide.waitFor("id:login-title");
  expect(wide.shows("id:about-page")).toBe(false);
  expect(hasText(wide, "登录 GoMate")).toBe(true);

  const register = await launch("/about", baseNet(), { width: 1280, height: 900 });
  await register.waitFor("id:about-register");
  await register.press("id:about-register");
  await register.waitFor("id:login-title");
  expect(register.shows("id:about-page")).toBe(false);
  expect(hasText(register, "注册 GoMate")).toBe(true);

  const narrow = await launch("/about", baseNet(), { width: 390, height: 844 });
  await narrow.waitFor("id:about-login");
  await narrow.press("id:about-login");
  await narrow.waitFor("id:login-title");
  expect(narrow.shows("id:about-page")).toBe(false);
});

test("signed-in visitors see about without login or register and return to the app", async () => {
  const app = await launch("/about", baseNet(SESSION_USER), { width: 1280, height: 900 });
  await app.waitFor("id:about-page");
  expect(app.shows("id:about-login")).toBe(false);
  expect(app.shows("id:about-register")).toBe(false);
  expect(app.shows("id:about-back-home")).toBe(true);
  expect(app.shows("id:app-shell")).toBe(false);
  await app.press("id:about-back-home");
  await app.waitFor("id:discover-summary");
  expect(app.shows("id:app-shell")).toBe(true);
  expect(app.shows("id:about-page")).toBe(false);
  expect(app.shows("id:guest-home")).toBe(false);
});

test("about page shows the snow drift during the Christmas campaign", async () => {
  const festive = await launch("/about", baseNet(), { now: FESTIVE_TIME });
  await festive.waitFor("id:about-page");
  expect(festive.shows("id:festive-snow-drift-about")).toBe(true);
  expect(festive.shows("id:guest-festive-toggle")).toBe(false);
  await festive.scroll("id:about-scroll", 10000);
  await festive.waitUntil(() => {
    const backTop = festive.layout("id:about-back-to-top");
    return backTop !== null && !backTop.clipped;
  });
  const backTop = festive.layout("id:about-back-to-top");
  if (!backTop) throw new Error("about back-to-top missing");
  expect(backTop.y + backTop.height).toBeLessThanOrEqual(844 - 26);
});
