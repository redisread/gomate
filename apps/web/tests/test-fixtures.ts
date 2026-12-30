/** Shared fake-data builders for Web app tests. */

import { open, type OpenOptions, type StubRequest } from "nsh/test";
import type { ActivityPublic, ActivityViewer, LocationPublic } from "@gomate/app/core";

export const ORIGIN = "https://gomate.test";
export const OFF_CAMPAIGN_NOW = Date.parse("2026-06-01T04:00:00.000Z");
export const TAG_1 = { id: "tag-1", name: "古建" };
export const TAG_2 = { id: "tag-2", name: "摄影" };
export const SESSION_U1 = { user: { id: "u-1", email: "linmo@example.com", nickname: "林默" } };
export const CITY_SZ = { id: "city-sz", name: "深圳" };
export const SESSION_USER = {
  id: "u-me",
  email: "linmo@example.com",
  name: "林默",
  nickname: "林默",
};

export type Net = Exclude<NonNullable<OpenOptions["network"]>, "live">;
export type Req = StubRequest;

export function makeActivity(overrides: Partial<ActivityPublic> = {}): ActivityPublic {
  return {
    id: "act-1",
    title: "南头古城巷弄散步",
    description: "从南门牌坊走到中山公园，约 2 公里。",
    type: "citywalk",
    tags: [],
    primary_location: {
      id: "loc-1",
      name: "南头古城",
      address: "深圳市南山区",
      cover_image: null,
    },
    is_multi_stop: false,
    starts_at: "2026-12-26T08:30:00.000Z",
    ends_at: "2026-12-26T10:00:00.000Z",
    timezone: "Asia/Shanghai",
    capacity: 5,
    going_count: 3,
    spots_left: 2,
    recruitment_open: true,
    lifecycle: "pending_confirmation",
    plan_revision: 1,
    confirmed_at: null,
    cancelled_at: null,
    host: { nickname: "阿晴", avatar_url: null },
    created_at: "2026-12-19T08:00:00.000Z",
    updated_at: "2026-12-19T08:00:00.000Z",
    ...overrides,
  };
}

export function makeViewer(overrides: Partial<ActivityViewer> = {}): ActivityViewer {
  return {
    role: "none",
    joined: false,
    membership: null,
    conversation_id: null,
    left_reason: null,
    can_join: true,
    can_leave: false,
    can_confirm: false,
    can_edit: false,
    can_cancel: false,
    can_remove_members: false,
    can_read_group: false,
    can_ask_host: false,
    can_view_members: false,
    ...overrides,
  };
}

export function makeLocation(overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id: "loc-1",
    region_id: "region-1",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 2,
    ...overrides,
  };
}

export function makePlace(id: string, overrides: Partial<LocationPublic> = {}): LocationPublic {
  return {
    id,
    region_id: "region-1",
    name: `地点 ${id}`,
    description: `描述 ${id}`,
    address: "深圳市南山区",
    suitable_activity_types: ["citywalk"],
    tags: [],
    images: [],
    open_activity_count: 0,
    ...overrides,
  };
}

export function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return {
    status,
    body: { type: `urn:gomate:problem:${code}`, title: code, status, code, ...extra },
  };
}

export function baseShell(
  overrides: Record<string, unknown> = {},
  options: { session?: unknown; cities?: unknown[]; tags?: unknown[] } = {},
) {
  return {
    "GET */v1/auth/get-session": { status: 200, body: options.session ?? null },
    "GET */v1/cities": {
      status: 200,
      body: { items: options.cities ?? [{ id: "city-sz", name: "深圳市" }] },
    },
    "GET */v1/tags": { status: 200, body: { items: options.tags ?? [TAG_1, TAG_2] } },
    "GET */v1/me/unread": {
      status: 200,
      body: { total: 0, direct: 0, activity_group: 0, notices: 0 },
    },
    "GET */v1/conversations?*": { status: 200, body: { items: [], next_cursor: null } },
    "GET */v1/notices?*": {
      status: 200,
      body: { items: [], next_cursor: null, unread_count: 0 },
    },
    ...overrides,
  };
}

/**
 * Keep ordinary headless tests independent from real-world animation delays.
 * Tests that need a different date or an advancing clock pass an explicit clock.
 */
export function openDeterministic(entry: string, options: OpenOptions = {}) {
  return open(entry, {
    ...options,
    clock: options.clock ?? { time: OFF_CAMPAIGN_NOW },
  });
}

export function openTestApp(
  start: string,
  network: Net,
  params: Record<string, unknown> = {},
  options: {
    width?: number;
    height?: number;
    platform?: "web" | "ios";
    manualClock?: boolean;
    handlers?: Record<string, unknown | ((data: unknown) => unknown)>;
  } = {},
) {
  return open("./app-test-entry.tsx", {
    platform: options.platform ?? "web",
    width: options.width ?? 390,
    height: options.height ?? 844,
    host: {
      params: { api_base: ORIGIN, start, ...params },
      ...(options.handlers === undefined ? {} : { handlers: options.handlers }),
    },
    network,
    clock: options.manualClock ? {} : { time: OFF_CAMPAIGN_NOW },
  });
}

export function appearanceProfile(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "u-me",
    name: "linmo",
    nickname: "林默",
    email: "linmo@example.com",
    email_verified: true,
    avatar_url: null,
    bio: "周末爱逛老城区，喜欢拍照和速写。",
    gender: null,
    role: "member",
    status: "active",
    created_at: "2026-12-19T08:00:00.000Z",
    appearance: { theme: "warm", mode: "system", festive_decorations: true },
    ...overrides,
  };
}

export const LOCATIONS: LocationPublic[] = [
  {
    id: "loc-1",
    region_id: "region-sz",
    name: "南头古城",
    description: "街巷里是城墙遗迹、老屋和小店。",
    address: "深圳市南山区南头街道",
    suitable_activity_types: ["citywalk", "food_and_drink"],
    tags: [],
    images: [],
    open_activity_count: 2,
  },
  {
    id: "loc-2",
    region_id: "region-sz",
    name: "深圳湾公园",
    description: "沿着海滨栈道走到红树林。",
    address: "深圳市南山区滨海大道",
    suitable_activity_types: ["hiking"],
    tags: [],
    images: [],
    open_activity_count: 1,
  },
];

export const ACTIVITIES: ActivityPublic[] = [
  makeActivity(),
  makeActivity({
    id: "act-2",
    title: "深圳湾日落骑行",
    description: "沿着海边骑到红树林，看日落再回程。",
    type: "hiking",
    primary_location: {
      id: "loc-2",
      name: "深圳湾公园",
      address: "深圳市南山区滨海大道",
      cover_image: null,
    },
    going_count: 2,
    spots_left: 4,
    host: { nickname: "阿墨", avatar_url: null },
  }),
];
