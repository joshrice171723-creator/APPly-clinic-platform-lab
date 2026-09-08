import { describe, expect, it } from "vitest";
import {
  SITE_DAYS,
  siteFormValue,
  validateSiteForm,
} from "../src/features/clinic/SiteFormFields";

describe("site form normalization", () => {
  it("keeps the first valid hour per day, supplies missing defaults, and exposes server-data warnings", () => {
    const normalized = siteFormValue({
      id: 8,
      code: "MAIN",
      name: "Main clinic",
      timezone_override: "America/Chicago",
      operating_hours: [
        {
          id: 10,
          day_of_week: 1,
          closed: false,
          open_time: "20:00",
          close_time: "19:00",
        },
        {
          id: 11,
          day_of_week: 1,
          closed: false,
          open_time: "09:00",
          close_time: "17:00",
        },
        {
          id: 12,
          day_of_week: 9,
          closed: true,
          open_time: null,
          close_time: null,
        },
      ],
    });

    expect(
      normalized.value.operating_hours.map((hour) => hour.day_of_week),
    ).toEqual(SITE_DAYS.map(([day]) => day));
    expect(normalized.value.operating_hours[1]).toMatchObject({
      id: 10,
      open_time: "20:00",
      close_time: "19:00",
    });
    expect(normalized.warnings.operating_hours).toMatch(
      /incomplete or malformed/i,
    );
    expect(validateSiteForm(normalized.value)["operating_hours.1"]).toMatch(
      /closing later/i,
    );
  });
});
