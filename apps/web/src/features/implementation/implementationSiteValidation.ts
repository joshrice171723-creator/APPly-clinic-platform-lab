import type {
  ImplementationSite,
  ImplementationSiteResponse,
  ImplementationSitesResponse,
} from "../../api/contracts";

export type {
  ImplementationSite,
  ImplementationSiteResponse,
  ImplementationSitesResponse,
} from "../../api/contracts";

type RecordValue = Record<string, unknown>;
type SiteStatus = "draft" | "active" | "temporarily_closed" | "retired";

const record = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const nullableText = (value: unknown): value is string | null =>
  value === null || typeof value === "string";
const timestamp = (value: unknown): value is string =>
  text(value) && Number.isFinite(Date.parse(value));
const status = (value: unknown): value is SiteStatus =>
  value === "draft" ||
  value === "active" ||
  value === "temporarily_closed" ||
  value === "retired";

/* Hour rows are shape-checked here. SiteFormFields exposes warnings for
 * duplicate or missing days and validation errors for invalid clock values. */
function hour(value: unknown): boolean {
  return (
    record(value) &&
    positiveInteger(value.id) &&
    typeof value.day_of_week === "number" &&
    typeof value.closed === "boolean" &&
    nullableText(value.open_time) &&
    nullableText(value.close_time)
  );
}

function exception(value: unknown): boolean {
  return (
    record(value) &&
    positiveInteger(value.id) &&
    typeof value.date === "string" &&
    typeof value.closed === "boolean" &&
    nullableText(value.open_time) &&
    nullableText(value.close_time) &&
    nullableText(value.reason)
  );
}

function site(value: unknown): value is ImplementationSite {
  return (
    record(value) &&
    positiveInteger(value.id) &&
    text(value.code) &&
    text(value.name) &&
    status(value.status) &&
    nullableText(value.timezone_override) &&
    nullableText(value.address_line1) &&
    nullableText(value.address_line2) &&
    nullableText(value.city) &&
    nullableText(value.state) &&
    nullableText(value.postal_code) &&
    nullableText(value.country) &&
    nullableText(value.phone) &&
    nullableText(value.contact_name) &&
    nullableText(value.contact_email) &&
    Array.isArray(value.operating_hours) &&
    value.operating_hours.every(hour) &&
    Array.isArray(value.hour_exceptions) &&
    value.hour_exceptions.every(exception) &&
    timestamp(value.updated_at)
  );
}

function envelope(
  value: unknown,
  expectedPracticeId: number,
): value is RecordValue {
  return (
    record(value) &&
    value.schema_version === "meta-clinic-implementation-v1" &&
    value.can_access_implementation === true &&
    record(value.practice) &&
    value.practice.id === expectedPracticeId &&
    positiveInteger(value.practice.id) &&
    text(value.practice.name) &&
    text(value.practice.timezone) &&
    record(value.configuration) &&
    positiveInteger(value.configuration.id) &&
    positiveInteger(value.configuration.version_number) &&
    value.configuration.lifecycle_state === "finalized" &&
    value.go_live_status === "pending"
  );
}

/** Reject a response before it can select a location for a different target. */
export function validImplementationSitesResponse(
  value: unknown,
  expectedPracticeId: number,
): value is ImplementationSitesResponse {
  return (
    envelope(value, expectedPracticeId) &&
    Array.isArray(value.sites) &&
    value.sites.every(site) &&
    new Set(value.sites.map((item) => item.id)).size === value.sites.length
  );
}

/** A mutation response must bind both the route target and the affected site. */
export function validImplementationSiteResponse(
  value: unknown,
  expectedPracticeId: number,
  expectedSiteId?: number,
): value is ImplementationSiteResponse {
  return (
    envelope(value, expectedPracticeId) &&
    site(value.site) &&
    typeof value.replayed === "boolean" &&
    (expectedSiteId === undefined || value.site.id === expectedSiteId)
  );
}
