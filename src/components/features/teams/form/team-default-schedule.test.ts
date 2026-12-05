import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const moduleUrl = pathToFileURL(resolve("src/components/features/teams/form/team-default-schedule.ts")).href;
const runSchedule = `import { teamDefaultSchedule } from ${JSON.stringify(moduleUrl)};
  console.log(JSON.stringify(teamDefaultSchedule(new Date(process.argv[1]))));`;

describe("team form calendar dates use the local clock", () => {
  it.each([
    ["Asia/Shanghai", "2026-05-02T23:07:00Z", "2026-05-03", "2026-05-03", "11:07"],
    ["Asia/Shanghai", "2026-05-03T14:35:00Z", "2026-05-03", "2026-05-04", "02:35"],
    ["America/Los_Angeles", "2027-01-01T06:15:00Z", "2026-12-31", "2027-01-01", "02:15"],
    ["America/Los_Angeles", "2026-03-08T08:30:00Z", "2026-03-08", "2026-03-08", "05:30"],
    ["America/Los_Angeles", "2026-11-01T07:30:00Z", "2026-11-01", "2026-11-01", "03:30"],
  ])("%s at %s", (tz, now, minDate, startDateInput, startClockInput) => {
    // TZ is process-wide; never change it in the shared test worker.
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", runSchedule, now], {
      encoding: "utf8",
      env: { ...process.env, TZ: tz },
    });
    expect(JSON.parse(output)).toEqual({ minDate, startDateInput, startClockInput });
  });
});
