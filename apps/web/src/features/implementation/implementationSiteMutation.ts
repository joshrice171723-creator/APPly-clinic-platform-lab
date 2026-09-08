import type {
  SiteFormValue,
  SiteHourExceptionInput,
  SiteOperatingHourInput,
} from "../clinic/SiteFormFields";

export type ImplementationSiteInput = Omit<
  SiteFormValue,
  "id" | "operating_hours" | "hour_exceptions"
> & {
  operating_hours: Omit<SiteOperatingHourInput, "id">[];
  hour_exceptions: Omit<SiteHourExceptionInput, "id">[];
};
export type FrozenImplementationSiteCreate = Readonly<{
  site: Readonly<ImplementationSiteInput>;
  idempotency_key: string;
}>;
export type FrozenImplementationSitePatch = Readonly<{
  site_id: number;
  expected_updated_at: string;
  site: Readonly<ImplementationSiteInput>;
  idempotency_key: string;
}>;

export type ImplementationSiteCreateState = {
  error: string;
  unknownAttempt?: FrozenImplementationSiteCreate;
};
export type ImplementationSitePatchState = {
  error: string;
  unknownAttempt?: FrozenImplementationSitePatch;
};

export const initialImplementationSiteCreateState: ImplementationSiteCreateState =
  {
    error: "",
  };
export const initialImplementationSitePatchState: ImplementationSitePatchState =
  {
    error: "",
  };

function cleanOptional(value: string | null | undefined): string | null {
  const clean = value?.trim();
  return clean || null;
}

/** Produces the site-only write body shared by create and conditional update. */
export function canonicalImplementationSiteInput(
  value: SiteFormValue,
): ImplementationSiteInput | undefined {
  const code = value.code.trim();
  const name = value.name.trim();
  if (!code || !name) return undefined;
  return {
    code,
    name,
    status: value.status,
    timezone_override: cleanOptional(value.timezone_override),
    address_line1: cleanOptional(value.address_line1),
    address_line2: cleanOptional(value.address_line2),
    city: cleanOptional(value.city),
    state: cleanOptional(value.state),
    postal_code: cleanOptional(value.postal_code),
    country: cleanOptional(value.country)?.toUpperCase() ?? null,
    phone: cleanOptional(value.phone),
    contact_name: cleanOptional(value.contact_name),
    contact_email: cleanOptional(value.contact_email),
    operating_hours: value.operating_hours.map((hour) => ({
      day_of_week: hour.day_of_week,
      closed: hour.closed,
      open_time: hour.closed ? null : hour.open_time,
      close_time: hour.closed ? null : hour.close_time,
    })),
    hour_exceptions: value.hour_exceptions.map((exception) => ({
      date: exception.date,
      closed: exception.closed,
      open_time: exception.closed ? null : exception.open_time,
      close_time: exception.closed ? null : exception.close_time,
      reason: cleanOptional(exception.reason),
    })),
  };
}

/** Freeze a complete canonical body so only the exact create can be retried. */
export function freezeImplementationSiteCreate(
  value: SiteFormValue,
  idempotencyKey: string,
): FrozenImplementationSiteCreate | undefined {
  const key = idempotencyKey.trim();
  const site = canonicalImplementationSiteInput(value);
  if (!key || !site) return undefined;
  return { idempotency_key: key, site };
}

/** Freeze the conditional update and its idempotency key for explicit replay. */
export function freezeImplementationSitePatch(
  siteId: number,
  expectedUpdatedAt: string,
  value: SiteFormValue,
  idempotencyKey: string,
): FrozenImplementationSitePatch | undefined {
  const idempotency_key = idempotencyKey.trim();
  const site = canonicalImplementationSiteInput(value);
  if (
    !Number.isSafeInteger(siteId) ||
    siteId <= 0 ||
    !expectedUpdatedAt ||
    !idempotency_key ||
    !site
  )
    return undefined;
  return {
    site_id: siteId,
    expected_updated_at: expectedUpdatedAt,
    site,
    idempotency_key,
  };
}

/** Only a transport failure, timeout, or 5xx permits explicit create recovery. */
export function mustReconcileImplementationSiteMutation(status?: number) {
  return status === undefined || status === 408 || status >= 500;
}

export function recordImplementationSiteCreateFailure(
  state: ImplementationSiteCreateState,
  attempt: FrozenImplementationSiteCreate,
  status: number | undefined,
  error: string,
): ImplementationSiteCreateState {
  return mustReconcileImplementationSiteMutation(status)
    ? { ...state, error, unknownAttempt: attempt }
    : { ...state, error, unknownAttempt: undefined };
}

/** Same-key replay is the only permissible retry after an uncertain POST. */
export function retryImplementationSiteCreate(
  state: ImplementationSiteCreateState,
) {
  return state.unknownAttempt;
}

export function preserveImplementationSiteCreateAcrossRefresh(
  state: ImplementationSiteCreateState,
) {
  return state;
}

/** Unknown PATCH outcomes retain only the exact frozen conditional update. */
export function recordImplementationSitePatchFailure(
  state: ImplementationSitePatchState,
  attempt: FrozenImplementationSitePatch,
  status: number | undefined,
  error: string,
): ImplementationSitePatchState {
  return mustReconcileImplementationSiteMutation(status)
    ? { ...state, error, unknownAttempt: attempt }
    : { ...state, error, unknownAttempt: undefined };
}

/** Same-key PATCH replay is explicit; callers may instead reconcile by reload. */
export function retryImplementationSitePatch(
  state: ImplementationSitePatchState,
) {
  return state.unknownAttempt;
}
