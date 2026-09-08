import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import type { ClinicPlatformConfiguration } from "../src/api/contracts";

const resource = vi.hoisted(() => ({
  data: undefined as ClinicPlatformConfiguration | undefined,
}));

vi.mock("../src/shared/ui", () => ({
  Card: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
  LoadState: ({ error }: { error?: string }) => <p>{error ?? "Loading"}</p>,
  useResource: () => ({ data: resource.data, refresh: () => {} }),
}));

import {
  ClinicProfileSettings,
  validPlatformConfiguration,
} from "../src/features/clinic/ClinicProfileSettings";

const configuration: ClinicPlatformConfiguration = {
  schema_version: "meta-clinic-platform-configuration-v2",
  registry_version: "meta-clinic-capabilities-v1",
  practice: { id: 41, name: "Synthetic configurable clinic" },
  can_manage_setup: true,
  modules: [
    {
      key: "patient_registry",
      name: "Patient registry",
      description: "Synthetic patient identities.",
      dependencies: [],
      configurable: false,
      locked_reason: "Core clinic identity is fixed during setup.",
    },
    {
      key: "inventory",
      name: "Inventory",
      description: "Synthetic stock evidence.",
      dependencies: [],
      configurable: true,
      locked_reason: null,
    },
  ],
  available_profiles: [
    {
      key: "primary_care",
      name: "Primary / cash-pay medical",
      summary: "Broad shared-clinic foundation.",
      modules: { patient_registry: true, inventory: true },
      settings: {
        scheduling: {
          policy_key: "primary-care-standard",
          policy_version: 1,
          minimum_duration_minutes: 10,
          maximum_duration_minutes: 180,
          room_mode: "optional",
        },
      },
      impact: {
        enabled_modules: [],
        disabled_modules: [],
        scheduling_policy_changed: false,
        preserves_existing_records: true,
      },
    },
    {
      key: "therapy",
      name: "Therapy / behavioral health",
      summary: "Longer appointment foundation.",
      modules: { patient_registry: true, inventory: false },
      settings: {
        scheduling: {
          policy_key: "therapy-standard",
          policy_version: 1,
          minimum_duration_minutes: 45,
          maximum_duration_minutes: 120,
          room_mode: "optional",
        },
      },
      impact: {
        enabled_modules: [],
        disabled_modules: ["inventory"],
        scheduling_policy_changed: true,
        preserves_existing_records: true,
      },
    },
  ],
  active: {
    id: 91,
    version_number: 1,
    profile_key: "primary_care",
    lifecycle_state: "draft",
    module_overrides: {},
    modules: { patient_registry: true, inventory: true },
    settings: {
      scheduling: {
        policy_key: "primary-care-standard",
        policy_version: 1,
        minimum_duration_minutes: 10,
        maximum_duration_minutes: 180,
        room_mode: "optional",
      },
    },
    activated_at: "2026-09-08T12:00:00.000000Z",
    reason: "Synthetic initial configuration",
    activated_by_user_id: null,
  },
  history: [
    {
      id: 91,
      version_number: 1,
      profile_key: "primary_care",
      activated_at: "2026-09-08T12:00:00.000000Z",
      reason: "Synthetic initial configuration",
      active: true,
    },
  ],
};

describe("clinic profile settings", () => {
  it("never throws or accepts arbitrary JSON as a clinic configuration", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(validPlatformConfiguration(value, 41)).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it("rejects missing nested data, invalid policies and unrenderable history", () => {
    const malformed: unknown[] = [
      { ...configuration, practice: null },
      { ...configuration, modules: {} },
      { ...configuration, available_profiles: null },
      { ...configuration, active: { ...configuration.active, settings: {} } },
      {
        ...configuration,
        active: { ...configuration.active, modules: { inventory: true } },
      },
      {
        ...configuration,
        active: {
          ...configuration.active,
          module_overrides: { unsupported_module: true },
        },
      },
      {
        ...configuration,
        history: [{ ...configuration.history[0], activated_at: "invalid" }],
      },
      { ...configuration, history: [{ ...configuration.history[0], id: 999 }] },
    ];
    malformed.forEach((value) =>
      expect(validPlatformConfiguration(value, 41)).toBe(false),
    );
  });

  it("renders a recoverable error instead of exposing an incomplete response", () => {
    resource.data = {
      ...configuration,
      available_profiles: null,
    } as unknown as ClinicPlatformConfiguration;
    const html = renderToStaticMarkup(
      <ClinicProfileSettings practiceId={41} />,
    );
    expect(html).toContain("Unable to verify this clinic composition");
    expect(html).toContain("Reload clinic composition");
    expect(html).not.toContain("Review setup change");
  });
  it("rejects a configuration response owned by another practice", () => {
    expect(validPlatformConfiguration(configuration, 41)).toBe(true);
    expect(validPlatformConfiguration(configuration, 42)).toBe(false);
  });

  it("shows profile rules, module availability and immutable history", () => {
    resource.data = configuration;
    const html = renderToStaticMarkup(
      <ClinicProfileSettings
        practiceId={41}
      />,
    );

    expect(html).toContain("Primary / cash-pay medical");
    expect(html).toContain("10–180 minutes");
    expect(html).toContain("Included modules");
    expect(html).toContain("Included");
    expect(html).toContain("Configuration history");
    expect(html).toContain("Synthetic initial configuration");
    expect(html).toContain("Review setup change");
  });

  it("uses the server-projected setup authority instead of clinic role visibility", () => {
    resource.data = { ...configuration, can_manage_setup: false };
    const html = renderToStaticMarkup(<ClinicProfileSettings practiceId={41} />);

    expect(html).toContain(
      "Only an authorized implementation user can compose or finalize this clinic setup.",
    );
    expect(html).not.toContain("Review setup change");
    expect(html).not.toContain("Review finalization");
  });

  it("keeps the change action disabled until another profile is selected", () => {
    resource.data = configuration;
    const html = renderToStaticMarkup(
      <ClinicProfileSettings practiceId={41} />,
    );

    expect(html).toContain("Review setup change");
    expect(html).toContain("Choose a different profile or inventory setting");
    expect(html).toContain('value="primary_care"');
    expect(html).toContain('value="therapy"');
    expect(html).toContain("disabled");
  });
});
