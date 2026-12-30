import type { ActivitiesList, ActivitiesListInput, Me } from "@gomate/api-contract";
import type { SessionUser } from "../auth";
import type { Env } from "../env";
import { listPublicActivities } from "../modules/activities";
import { meDto } from "../modules/identity";

export function getMe(actor: SessionUser): Me {
  return meDto(actor);
}

export function listActivities(env: Env, input: ActivitiesListInput): Promise<ActivitiesList> {
  return listPublicActivities(env, {
    cityId: input.cityId,
    locationId: input.locationId,
    type: input.type,
    tagIds: input.tagIds,
    limit: input.limit,
    cursor: input.cursor,
  });
}
