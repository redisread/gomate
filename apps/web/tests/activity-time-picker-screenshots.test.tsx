import { expect, test } from "nsh/test";
import { baseShell, OFF_CAMPAIGN_NOW, openTestApp, type Net } from "./test-fixtures";

const SESSION = { user: { id: "u-1", email: "linmo@example.com", nickname: "林默" } };

function network(): Net {
  return baseShell(
    {
      "GET */v1/locations?*": {
        status: 200,
        body: {
          items: [
            {
              id: "loc-1",
              region_id: "region-1",
              name: "南头古城",
              description: "街巷里是城墙遗迹、老屋和小店。",
              address: "深圳市南山区南头街道",
              latitude: 22.543096,
              longitude: 114.057865,
              suitable_activity_types: [],
              tags: [],
              images: [],
              open_activity_count: 0,
            },
          ],
          next_cursor: null,
        },
      },
    },
    { session: SESSION },
  );
}

async function capture(width: number, height: number, name: string): Promise<void> {
  const app = await openTestApp(
    "/activities/new",
    network(),
    { now: OFF_CAMPAIGN_NOW },
    {
      width,
      height,
    },
  );
  await app.waitFor("id:publish-time-summary");
  await app.press("id:publish-time-summary");
  await app.waitFor("id:publish-time-date-panel");
  await app.screenshot(`.nsh/web-screenshots/${name}-top.png`);
  await app.scroll("id:publish-time-scroll", 5000);
  await app.screenshot(`.nsh/web-screenshots/${name}-bottom.png`);
  expect(app.shows("id:publish-time-next")).toBe(true);
}

test("activity-time-picker-screenshots: narrow 320x568", async () => {
  await capture(320, 568, "activity-time-picker-320x568");
});

test("activity-time-picker-screenshots: desktop 1280x900", async () => {
  await capture(1280, 900, "activity-time-picker-1280x900");
});
