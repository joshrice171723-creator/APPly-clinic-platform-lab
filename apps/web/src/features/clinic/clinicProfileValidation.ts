import type {
  ClinicPlatformConfiguration,
  ClinicPlatformPreview,
} from "../../api/contracts";

type RecordValue = Record<string, unknown>;
type ValidConfiguration = ClinicPlatformConfiguration & {
  active: NonNullable<ClinicPlatformConfiguration["active"]>;
};

const record = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const positiveInteger = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(text);
const date = (value: unknown) =>
  text(value) && Number.isFinite(Date.parse(value));
const profileKey = (value: unknown): value is "primary_care" | "therapy" =>
  value === "primary_care" || value === "therapy";

function scheduling(value: unknown): boolean {
  if (!record(value) || !record(value.scheduling)) return false;
  const policy = value.scheduling;
  return (
    text(policy.policy_key) &&
    positiveInteger(policy.policy_version) &&
    positiveInteger(policy.minimum_duration_minutes) &&
    positiveInteger(policy.maximum_duration_minutes) &&
    Number(policy.minimum_duration_minutes) <=
      Number(policy.maximum_duration_minutes) &&
    ["optional", "required"].includes(String(policy.room_mode))
  );
}

function moduleOverrides(value: unknown, configurableKeys: string[]): boolean {
  return (
    record(value) &&
    Object.keys(value).every(
      (key) => configurableKeys.includes(key) && typeof value[key] === "boolean",
    )
  );
}

function transitionImpact(value: unknown, moduleKeys: string[]): boolean {
  if (!record(value)) return false;
  return (
    strings(value.enabled_modules) &&
    strings(value.disabled_modules) &&
    [...value.enabled_modules, ...value.disabled_modules].every((key) =>
      moduleKeys.includes(key),
    ) &&
    typeof value.scheduling_policy_changed === "boolean" &&
    value.preserves_existing_records === true
  );
}

/** Validate before any nested response field is used for rendering or mutation. */
export function validPlatformConfiguration(
  value: unknown,
  practiceId: number,
): value is ValidConfiguration {
  if (
    !record(value) ||
    value.schema_version !== "meta-clinic-platform-configuration-v2" ||
    value.registry_version !== "meta-clinic-capabilities-v1" ||
    !record(value.practice) ||
    value.practice.id !== practiceId ||
    !text(value.practice.name) ||
    typeof value.can_manage_setup !== "boolean" ||
    !Array.isArray(value.modules) ||
    !value.modules.length ||
    !Array.isArray(value.available_profiles) ||
    !value.available_profiles.length ||
    !record(value.active) ||
    !Array.isArray(value.history)
  )
    return false;

  const modules = value.modules;
  if (
    !modules.every(
      (module) =>
        record(module) &&
        text(module.key) &&
        text(module.name) &&
        text(module.description) &&
        strings(module.dependencies) &&
        typeof module.configurable === "boolean" &&
        (module.locked_reason === null || text(module.locked_reason)),
    )
  )
    return false;
  const keys = modules.map((module) => module.key as string);
  const configurableKeys = modules
    .filter((module) => module.configurable)
    .map((module) => module.key as string);
  if (
    new Set(keys).size !== keys.length ||
    modules.some((module) =>
      module.dependencies.some((key: string) => !keys.includes(key)),
    )
  )
    return false;
  const moduleSelection = (
    selection: unknown,
  ): selection is Record<string, boolean> =>
    record(selection) &&
    Object.keys(selection).length === keys.length &&
    keys.every((key) => typeof selection[key] === "boolean") &&
    modules.every(
      (module) =>
        !selection[module.key] ||
        module.dependencies.every((key: string) => selection[key] === true),
    );
  const active = value.active;
  if (
    !positiveInteger(active.id) ||
    !positiveInteger(active.version_number) ||
    !profileKey(active.profile_key) ||
    !["draft", "finalized"].includes(String(active.lifecycle_state)) ||
    !moduleOverrides(active.module_overrides, configurableKeys) ||
    !moduleSelection(active.modules) ||
    !scheduling(active.settings) ||
    !date(active.activated_at) ||
    !text(active.reason) ||
    !(
      active.activated_by_user_id === null ||
      positiveInteger(active.activated_by_user_id)
    )
  )
    return false;
  const profiles = value.available_profiles;
  if (
    !profiles.every(
      (profile) =>
        record(profile) &&
        profileKey(profile.key) &&
        text(profile.name) &&
        text(profile.summary) &&
        moduleSelection(profile.modules) &&
        scheduling(profile.settings) &&
        transitionImpact(profile.impact, keys),
    )
  )
    return false;
  if (
    new Set(profiles.map((profile) => profile.key)).size !== profiles.length ||
    !profiles.some((profile) => profile.key === active.profile_key)
  )
    return false;
  if (
    !value.history.every(
      (version) =>
        record(version) &&
        positiveInteger(version.id) &&
        positiveInteger(version.version_number) &&
        profileKey(version.profile_key) &&
        date(version.activated_at) &&
        text(version.reason) &&
        typeof version.active === "boolean",
    )
  )
    return false;
  const activeHistory = value.history.filter((version) => version.active);
  return (
    activeHistory.length === 1 &&
    activeHistory[0].id === active.id &&
    activeHistory[0].version_number === active.version_number &&
    activeHistory[0].profile_key === active.profile_key
  );
}

export function validPlatformPreviewResponse(
  value: unknown,
  practiceId: number,
): value is ValidConfiguration & { preview: ClinicPlatformPreview } {
  if (!validPlatformConfiguration(value, practiceId) || !record(value.preview))
    return false;
  const preview = value.preview;
  const moduleKeys = value.modules.map((module) => module.key);
  return (
    profileKey(preview.profile_key) &&
    moduleOverrides(
      preview.module_overrides,
      value.modules
        .filter((module) => module.configurable)
        .map((module) => module.key),
    ) &&
    record(preview.modules) &&
    Object.keys(preview.modules).length === moduleKeys.length &&
    moduleKeys.every((key) => typeof preview.modules[key] === "boolean") &&
    scheduling(preview.settings) &&
    transitionImpact(preview.impact, moduleKeys)
  );
}
