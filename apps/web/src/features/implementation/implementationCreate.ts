export type FrozenImplementationCreate = {
  name: string;
  timezone: string;
  idempotency_key: string;
};

export type ImplementationCreateState = {
  name: string;
  timezone: string;
  error: string;
  unknownAttempt?: FrozenImplementationCreate;
};

export const initialImplementationCreateState: ImplementationCreateState = {
  name: "",
  timezone: "",
  error: "",
};

/** Freeze the exact create intent before a request so an unknown outcome can only retry it. */
export function freezeImplementationCreate(
  name: string,
  timezone: string,
  idempotencyKey: string,
): FrozenImplementationCreate | undefined {
  const cleanName = name.trim();
  const cleanTimezone = timezone.trim();
  return cleanName && cleanTimezone
    ? { name: cleanName, timezone: cleanTimezone, idempotency_key: idempotencyKey }
    : undefined;
}

/** Only a transport failure, request timeout, or 5xx leaves a create outcome uncertain. */
export function mustReconcileImplementationCreate(status?: number) {
  return status === undefined || status === 408 || status >= 500;
}

/** Keep an unknown create's exact payload across list refreshes and retries. */
export function recordImplementationCreateFailure(
  state: ImplementationCreateState,
  attempt: FrozenImplementationCreate,
  status: number | undefined,
  error: string,
): ImplementationCreateState {
  return mustReconcileImplementationCreate(status)
    ? { ...state, error, unknownAttempt: attempt }
    : { ...state, error, unknownAttempt: undefined };
}

export function retryImplementationCreate(
  state: ImplementationCreateState,
) {
  return state.unknownAttempt;
}

/** Resource refreshes must never discard an unreconciled create attempt. */
export function preserveImplementationCreateAcrossRefresh(
  state: ImplementationCreateState,
) {
  return state;
}

/** This is an acknowledgement, not server-side cancellation of the old request. */
export function abandonUnreconciledImplementationCreate(
  state: ImplementationCreateState,
): ImplementationCreateState {
  return {
    ...state,
    error: "The earlier create outcome remains unconfirmed. A new request uses a new key and could duplicate it.",
    unknownAttempt: undefined,
  };
}
