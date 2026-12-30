import {
  LocationPublicSchema,
  type ActivityDetail,
  type City,
  type LocationPublic,
  type LocationsList,
  type LocationsListInput,
  type Tag,
} from "@gomate/api-contract";
import type { Env } from "../env";
import { getActivityDetail } from "../modules/activities";
import { listCities, listTags } from "../modules/catalog";
import { getPublicLocation, listPublicLocations } from "../modules/locations";

export { getMe, listActivities } from "./phase1";

export async function catalogCities(env: Env): Promise<{ items: City[] }> {
  return listCities(env);
}

export async function catalogTags(env: Env): Promise<{ items: Tag[] }> {
  return listTags(env);
}

export async function locationsList(env: Env, input: LocationsListInput): Promise<LocationsList> {
  const page = await listPublicLocations(env, {
    cityId: input.cityId,
    q: input.q,
    type: input.type,
    hasOpen: input.hasOpen,
    tagIds: input.tagIds,
    limit: input.limit,
    cursor: input.cursor,
  });
  return {
    items: page.items.map((item) => LocationPublicSchema.parse(item)),
    next_cursor: page.next_cursor,
  };
}

export async function locationsGet(env: Env, id: string): Promise<LocationPublic> {
  return LocationPublicSchema.parse(await getPublicLocation(env, id));
}

export function activitiesGet(
  env: Env,
  id: string,
  viewerId: string | null,
): Promise<ActivityDetail> {
  return getActivityDetail(env, id, viewerId);
}
