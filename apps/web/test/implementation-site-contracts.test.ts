import { describe, expect, it } from "vitest";
import {
  freezeImplementationSiteCreate,
  freezeImplementationSitePatch,
  initialImplementationSiteCreateState,
  initialImplementationSitePatchState,
  recordImplementationSiteCreateFailure,
  recordImplementationSitePatchFailure,
  retryImplementationSiteCreate,
  retryImplementationSitePatch,
} from "../src/features/implementation/implementationSiteMutation";
import {
  validImplementationSiteResponse,
  validImplementationSitesResponse,
} from "../src/features/implementation/implementationSiteValidation";
import { emptySiteFormValue } from "../src/features/clinic/SiteFormFields";

const site = {
  id: 11,
  code: "MAIN",
  name: "Main clinic",
  status: "draft",
  timezone_override: "America/Chicago",
  address_line1: null,
  address_line2: null,
  city: null,
  state: null,
  postal_code: null,
  country: "US",
  phone: null,
  contact_name: null,
  contact_email: null,
  operating_hours: [],
  hour_exceptions: [],
  updated_at: "2026-09-08T18:00:00Z",
};
const envelope = {
  schema_version: "meta-clinic-implementation-v1",
  can_access_implementation: true,
  practice: { id: 7, name: "North clinic", timezone: "America/Chicago" },
  configuration: { id: 3, version_number: 2, lifecycle_state: "finalized" },
  go_live_status: "pending",
};

describe("implementation site contracts", () => {
  it("rejects a site response for a different target even when its site is valid", () => {
    const response = { ...envelope, site, replayed: false };
    expect(validImplementationSiteResponse(response, 7, 11)).toBe(true);
    expect(
      validImplementationSiteResponse(
        { ...response, replayed: "false" },
        7,
        11,
      ),
    ).toBe(false);
    expect(validImplementationSiteResponse(response, 8, 11)).toBe(false);
    expect(validImplementationSiteResponse(response, 7, 12)).toBe(false);
    expect(
      validImplementationSitesResponse({ ...envelope, sites: [site] }, 7),
    ).toBe(true);
  });

  it("retains only an exact frozen create on uncertain outcomes", () => {
    const attempt = freezeImplementationSiteCreate(
      { ...emptySiteFormValue(), code: " MAIN ", name: " Main clinic " },
      "site-key",
    );
    expect(attempt).toMatchObject({
      idempotency_key: "site-key",
      site: { code: "MAIN", name: "Main clinic" },
    });
    expect(
      retryImplementationSiteCreate(
        recordImplementationSiteCreateFailure(
          initialImplementationSiteCreateState,
          attempt!,
          500,
          "Unknown outcome",
        ),
      ),
    ).toBe(attempt);
    expect(
      recordImplementationSiteCreateFailure(
        initialImplementationSiteCreateState,
        attempt!,
        422,
        "Rejected",
      ).unknownAttempt,
    ).toBeUndefined();
  });

  it("retains an exact frozen patch for explicit retry or reconciliation", () => {
    const attempt = freezeImplementationSitePatch(
      11,
      "2026-09-08T18:00:00Z",
      { ...emptySiteFormValue(), code: "MAIN", name: "Main clinic" },
      "patch-key",
    );
    const state = recordImplementationSitePatchFailure(
      initialImplementationSitePatchState,
      attempt!,
      408,
      "Timeout",
    );
    expect(retryImplementationSitePatch(state)).toBe(attempt);
    expect(state.unknownAttempt).toMatchObject({
      site_id: 11,
      idempotency_key: "patch-key",
    });
  });
});
