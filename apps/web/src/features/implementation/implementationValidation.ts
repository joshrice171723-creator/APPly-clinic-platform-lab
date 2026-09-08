import type {
  ImplementationPracticeDetail,
  ImplementationPracticeList,
} from "../../api/contracts";
import { validPlatformConfiguration } from "../clinic/clinicProfileValidation";

type RecordValue = Record<string, unknown>;

const record = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const timestamp = (value: unknown) => text(value) && Number.isFinite(Date.parse(value));
const lifecycle = (value: unknown) => value === "draft" || value === "finalized";
const profileKey = (value: unknown) =>
  value === "primary_care" || value === "therapy";

function summary(value: unknown): boolean {
  return (
    record(value) &&
    positiveInteger(value.id) &&
    text(value.name) &&
    text(value.timezone) &&
    record(value.configuration) &&
    positiveInteger(value.configuration.id) &&
    positiveInteger(value.configuration.version_number) &&
    lifecycle(value.configuration.lifecycle_state) &&
    profileKey(value.configuration.profile_key) &&
    value.go_live_status === "pending" &&
    timestamp(value.updated_at)
  );
}

/** Reject unexpected implementation payloads before they select a practice. */
export function validImplementationPracticeList(
  value: unknown,
): value is ImplementationPracticeList {
  return (
    record(value) &&
    value.schema_version === "meta-clinic-implementation-v1" &&
    typeof value.can_access_implementation === "boolean" &&
    Array.isArray(value.practices) &&
    value.practices.every(summary) &&
    new Set(value.practices.map((practice) => practice.id)).size ===
      value.practices.length
  );
}

/** A detail response must bind both its platform payload and route target. */
export function validImplementationPracticeDetail(
  value: unknown,
  expectedPracticeId?: number,
): value is ImplementationPracticeDetail {
  if (
    !record(value) ||
    value.schema_version !== "meta-clinic-implementation-v1" ||
    typeof value.can_access_implementation !== "boolean" ||
    !record(value.practice) ||
    !positiveInteger(value.practice.id) ||
    !text(value.practice.name) ||
    !text(value.practice.timezone) ||
    value.go_live_status !== "pending" ||
    (expectedPracticeId !== undefined && value.practice.id !== expectedPracticeId) ||
    !validPlatformConfiguration(value.configuration, value.practice.id)
  )
    return false;

  return (
    value.configuration.practice.id === value.practice.id &&
    value.configuration.practice.name === value.practice.name
  );
}
