import { describe, expect, it } from "vitest";
import {
  freezeImplementationCreate,
  initialImplementationCreateState,
  preserveImplementationCreateAcrossRefresh,
  recordImplementationCreateFailure,
  retryImplementationCreate,
} from "../src/features/implementation/implementationCreate";
import {
  validImplementationPracticeDetail,
  validImplementationPracticeList,
} from "../src/features/implementation/implementationValidation";

describe("implementation console contract guards", () => {
  it("accepts only a strict, server-authorized provisioned target list", () => {
    const list = {
      schema_version: "meta-clinic-implementation-v1",
      can_access_implementation: true,
      practices: [
        {
          id: 41,
          name: "North Clinic",
          timezone: "America/Chicago",
          configuration: {
            id: 99,
            version_number: 1,
            lifecycle_state: "draft",
            profile_key: "primary_care",
          },
          go_live_status: "pending",
          updated_at: "2026-09-08T12:00:00.000000Z",
        },
      ],
    };
    expect(validImplementationPracticeList(list)).toBe(true);
    expect(
      validImplementationPracticeList({ ...list, schema_version: "untrusted" }),
    ).toBe(false);
    expect(
      validImplementationPracticeList({
        ...list,
        practices: [{ ...list.practices[0], go_live_status: "ready" }],
      }),
    ).toBe(false);
  });

  it("rejects a detail response for a different route target before its configuration is used", () => {
    const configuration = {
      schema_version: "meta-clinic-platform-configuration-v2",
      registry_version: "meta-clinic-capabilities-v1",
      practice: { id: 42, name: "Other Clinic" },
      can_manage_setup: true,
      modules: [
        {
          key: "patient_registry",
          name: "Patient registry",
          description: "Required core records.",
          dependencies: [],
          configurable: false,
          locked_reason: "Required core authority.",
        },
      ],
      available_profiles: [
        {
          key: "primary_care",
          name: "Primary care",
          summary: "Core profile.",
          modules: { patient_registry: true },
          settings: {
            scheduling: {
              policy_key: "core",
              policy_version: 1,
              minimum_duration_minutes: 15,
              maximum_duration_minutes: 30,
              room_mode: "optional",
            },
          },
          impact: {
            enabled_modules: ["patient_registry"],
            disabled_modules: [],
            scheduling_policy_changed: false,
            preserves_existing_records: true,
          },
        },
      ],
      active: {
        id: 99,
        version_number: 1,
        profile_key: "primary_care",
        lifecycle_state: "draft",
        module_overrides: {},
        modules: { patient_registry: true },
        settings: {
          scheduling: {
            policy_key: "core",
            policy_version: 1,
            minimum_duration_minutes: 15,
            maximum_duration_minutes: 30,
            room_mode: "optional",
          },
        },
        activated_at: "2026-09-08T12:00:00.000000Z",
        reason: "Initial clinic configuration",
        activated_by_user_id: null,
      },
      history: [
        {
          id: 99,
          version_number: 1,
          profile_key: "primary_care",
          activated_at: "2026-09-08T12:00:00.000000Z",
          reason: "Initial clinic configuration",
          active: true,
        },
      ],
    };
    const wrongTarget = {
      schema_version: "meta-clinic-implementation-v1",
      can_access_implementation: true,
      practice: { id: 42, name: "Other Clinic", timezone: "America/Chicago" },
      configuration,
      go_live_status: "pending",
    };
    expect(validImplementationPracticeDetail(wrongTarget)).toBe(true);
    expect(validImplementationPracticeDetail(wrongTarget, 41)).toBe(false);
  });

  it("retains a 500 outcome across refresh and retries only the frozen same-key intent", () => {
    const frozen = freezeImplementationCreate(
      " North Clinic ",
      " America/Chicago ",
      "create-41",
    );
    expect(frozen).toEqual({
      name: "North Clinic",
      timezone: "America/Chicago",
      idempotency_key: "create-41",
    });
    expect(frozen).toEqual(freezeImplementationCreate("North Clinic", "America/Chicago", "create-41"));
    expect(freezeImplementationCreate("", "America/Chicago", "new-key")).toBeUndefined();
    const after500 = recordImplementationCreateFailure(
      { ...initialImplementationCreateState, name: "North Clinic", timezone: "America/Chicago" },
      frozen!,
      500,
      "The server did not confirm the request.",
    );
    expect(retryImplementationCreate(after500)).toEqual(frozen);
    expect(preserveImplementationCreateAcrossRefresh(after500)).toEqual(after500);
    expect(
      retryImplementationCreate(
        recordImplementationCreateFailure(
          initialImplementationCreateState,
          frozen!,
          408,
          "The request timed out.",
        ),
      ),
    ).toEqual(frozen);
  });
});
