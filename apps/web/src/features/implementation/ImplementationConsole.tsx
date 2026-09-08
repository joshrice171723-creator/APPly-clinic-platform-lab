import {
  useState,
  useRef,
  type Dispatch,
  type MouseEvent,
  type SetStateAction,
} from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { ImplementationPracticeDetail, User } from "../../api/contracts";
import { api, ApiError } from "../../api/client";
import { LoadState, useResource } from "../../shared/ui";
import { ClinicProfileSettings } from "../clinic/ClinicProfileSettings";
import { ImplementationLocations } from "./ImplementationLocations";
import {
  validImplementationPracticeDetail,
  validImplementationPracticeList,
} from "./implementationValidation";
import {
  abandonUnreconciledImplementationCreate,
  freezeImplementationCreate,
  initialImplementationCreateState,
  preserveImplementationCreateAcrossRefresh,
  recordImplementationCreateFailure,
  retryImplementationCreate,
  type ImplementationCreateState,
} from "./implementationCreate";

function consolePath(practiceId?: number) {
  return practiceId
    ? `/implementation/practices/${practiceId}`
    : "/implementation";
}

function displayUpdated(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function ConsoleDenied() {
  return (
    <section aria-labelledby="implementation-access-title">
      <Typography id="implementation-access-title" component="h1" variant="h4">
        Implementation console
      </Typography>
      <Alert severity="info" sx={{ mt: 2 }}>
        This console is available only to the authorized Omni implementation
        operator.
      </Alert>
    </section>
  );
}

function PracticeList() {
  const resource = useResource<unknown>("/api/implementation/practices");
  const [createState, setCreateState] = useState<ImplementationCreateState>(
    initialImplementationCreateState,
  );
  const [creating, setCreating] = useState(false);
  const createOutcomeUnknown = !!createState.unknownAttempt;
  const data = validImplementationPracticeList(resource.data)
    ? resource.data
    : undefined;
  const recoveredPractice = createState.unknownAttempt
    ? data?.practices.find(
        (practice) =>
          practice.name === createState.unknownAttempt?.name &&
          practice.timezone === createState.unknownAttempt?.timezone,
      )
    : undefined;

  async function create(retry = false) {
    const payload = retry
      ? retryImplementationCreate(createState)
      : freezeImplementationCreate(
          createState.name,
          createState.timezone,
          crypto.randomUUID(),
        );
    if (!payload || creating) {
      if (!payload)
        setCreateState((current) => ({
          ...current,
          error: "Enter a clinic name and time zone.",
        }));
      return;
    }
    setCreating(true);
    setCreateState((current) => ({ ...current, error: "" }));
    try {
      const result = await api<unknown>("/api/implementation/practices", {
        method: "POST",
        body: payload,
      });
      if (
        !validImplementationPracticeDetail(result) ||
        !result.can_access_implementation ||
        result.practice.name !== payload.name ||
        result.practice.timezone !== payload.timezone
      )
        throw new Error(
          "The created clinic could not be verified. Reload the clinic list before trying again.",
        );
      resource.refresh();
      window.location.assign(consolePath(result.practice.id));
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : undefined;
      const message =
        cause instanceof Error
          ? cause.message
          : "The clinic creation could not be confirmed.";
      setCreateState((current) =>
        recordImplementationCreateFailure(current, payload, status, message),
      );
    } finally {
      setCreating(false);
    }
  }
  function refreshClinics() {
    setCreateState(preserveImplementationCreateAcrossRefresh);
    resource.refresh();
  }
  if (resource.data === undefined)
    return (
      <section aria-labelledby="implementation-title">
        <Typography id="implementation-title" component="h1" variant="h4">
          Implementation console
        </Typography>
        <LoadState error={resource.error} />
        {resource.error && (
          <Button onClick={resource.refresh}>Reload clinics</Button>
        )}
      </section>
    );
  if (!data || !data.can_access_implementation)
    return (
      <section aria-labelledby="implementation-title">
        <Typography id="implementation-title" component="h1" variant="h4">
          Implementation console
        </Typography>
        <Alert severity="warning" sx={{ mt: 2 }}>
          The clinic list could not be verified for this signed-in account.
        </Alert>
        <Button sx={{ mt: 2 }} onClick={resource.refresh}>
          Reload clinics
        </Button>
      </section>
    );

  return (
    <Stack
      spacing={3}
      component="section"
      aria-labelledby="implementation-title"
    >
      <div>
        <Typography id="implementation-title" component="h1" variant="h4">
          Clinic implementation
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          Prepare a provisioned clinic composition. Operational readiness stays
          pending after configuration is finalized.
        </Typography>
      </div>
      <CreatePractice
        state={createState}
        busy={creating}
        onStateChange={setCreateState}
        onCreate={create}
      />
      {createOutcomeUnknown && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={refreshClinics}>
              Refresh list
            </Button>
          }
        >
          The clinic creation outcome is unconfirmed. Reconcile the list or
          retry the exact request before opening another clinic setup. A
          same-key server replay is the only confirmation; a possible list match
          is not proof of recovery.
        </Alert>
      )}
      <Divider />
      <div>
        <Typography component="h2" variant="h5">
          Provisioned clinics
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Up to 100 most recently provisioned clinics are shown.
        </Typography>
        {data.practices.length === 0 ? (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            No clinics are provisioned for implementation yet.
          </Typography>
        ) : (
          <Stack
            component="ul"
            spacing={1.5}
            sx={{ listStyle: "none", p: 0, mt: 2 }}
          >
            {data.practices.map((practice) => (
              <Paper
                component="li"
                key={practice.id}
                variant="outlined"
                sx={{ p: 2 }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.5}
                  sx={{
                    justifyContent: "space-between",
                    alignItems: { sm: "center" },
                  }}
                >
                  <div>
                    <Typography component="h3" variant="h6">
                      {practice.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {practice.timezone} ·{" "}
                      {practice.configuration.profile_key.replace("_", " ")} ·{" "}
                      configuration v{practice.configuration.version_number}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Updated {displayUpdated(practice.updated_at)}
                    </Typography>
                  </div>
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center" }}
                  >
                    <Chip
                      label="Operational readiness pending"
                      color="warning"
                      size="small"
                    />
                    {createOutcomeUnknown &&
                    recoveredPractice?.id === practice.id ? (
                      <Button component="a" href={consolePath(practice.id)}>
                        Open possible match
                      </Button>
                    ) : createOutcomeUnknown ? (
                      <Button disabled>Open setup</Button>
                    ) : (
                      <Button component="a" href={consolePath(practice.id)}>
                        Open setup
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </div>
    </Stack>
  );
}

function CreatePractice({
  state,
  busy,
  onStateChange,
  onCreate,
}: {
  state: ImplementationCreateState;
  busy: boolean;
  onStateChange: Dispatch<SetStateAction<ImplementationCreateState>>;
  onCreate: (retry?: boolean) => Promise<void>;
}) {
  const unknown = state.unknownAttempt;
  return (
    <Paper
      component="section"
      variant="outlined"
      sx={{ p: 2.5 }}
      aria-labelledby="create-clinic-title"
    >
      <Typography id="create-clinic-title" component="h2" variant="h5">
        Provision a clinic
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.5 }}>
        This creates a setup draft only. It does not provision membership or
        approve operational use.
      </Typography>
      <Stack
        component="form"
        spacing={2}
        sx={{ mt: 2 }}
        onSubmit={(event) => {
          event.preventDefault();
          void onCreate();
        }}
      >
        <TextField
          label="Clinic name"
          value={unknown?.name ?? state.name}
          disabled={busy || !!unknown}
          onChange={(event) =>
            onStateChange((current) => ({
              ...current,
              name: event.target.value,
              error: "",
            }))
          }
          slotProps={{ htmlInput: { maxLength: 120 } }}
          required
          fullWidth
        />
        <TextField
          label="Time zone"
          value={unknown?.timezone ?? state.timezone}
          disabled={busy || !!unknown}
          onChange={(event) =>
            onStateChange((current) => ({
              ...current,
              timezone: event.target.value,
              error: "",
            }))
          }
          slotProps={{ htmlInput: { maxLength: 80 } }}
          placeholder="America/Chicago"
          required
          fullWidth
        />
        {state.error && (
          <Alert severity={unknown ? "warning" : "error"}>{state.error}</Alert>
        )}
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
          {unknown ? (
            <>
              <Button
                variant="contained"
                disabled={busy}
                onClick={() => void onCreate(true)}
              >
                Retry exact request
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  if (
                    !window.confirm(
                      "Continue only after reconciling the clinic list. The earlier request remains unconfirmed and a later create could duplicate it.",
                    )
                  )
                    return;
                  onStateChange((current) =>
                    abandonUnreconciledImplementationCreate(current),
                  );
                }}
              >
                Acknowledge unresolved outcome
              </Button>
            </>
          ) : (
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? "Creating…" : "Create setup draft"}
            </Button>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
}

function PracticeDetail({ practiceId }: { practiceId: number }) {
  const path = `/api/implementation/practices/${practiceId}`;
  const resource = useResource<unknown>(path);
  const data = validImplementationPracticeDetail(resource.data, practiceId)
    ? resource.data
    : undefined;
  if (resource.data === undefined)
    return (
      <section aria-labelledby="implementation-practice-title">
        <Typography
          id="implementation-practice-title"
          component="h1"
          variant="h4"
        >
          Clinic setup
        </Typography>
        <LoadState error={resource.error} />
        {resource.error && (
          <Button onClick={resource.refresh}>Reload clinic</Button>
        )}
      </section>
    );
  if (!data || !data.can_access_implementation)
    return (
      <section aria-labelledby="implementation-practice-title">
        <Typography
          id="implementation-practice-title"
          component="h1"
          variant="h4"
        >
          Clinic setup
        </Typography>
        <Alert severity="warning" sx={{ mt: 2 }}>
          The selected clinic could not be verified for implementation.
        </Alert>
        <Button sx={{ mt: 2 }} component="a" href="/implementation">
          Return to implementation clinics
        </Button>
      </section>
    );
  return <VerifiedPracticeDetail key={practiceId} data={data} />;
}

function PracticeLocations({ practiceId }: { practiceId: number }) {
  const locationsDirty = useRef(false);
  return (
    <ImplementationLocations
      key={practiceId}
      practiceId={practiceId}
      onDirtyChange={(dirty) => {
        locationsDirty.current = dirty;
      }}
      onBack={() => {
        if (!locationsDirty.current)
          window.location.assign(consolePath(practiceId));
      }}
    />
  );
}

function VerifiedPracticeDetail({
  data,
}: {
  data: ImplementationPracticeDetail;
}) {
  const practiceId = data.practice.id;
  const [setupDirty, setSetupDirty] = useState(false);
  const locationsPath = `${consolePath(practiceId)}/locations`;
  function returnToList() {
    if (
      setupDirty &&
      !window.confirm(
        "Discard the unreviewed clinic setup choice and return to the implementation list?",
      )
    )
      return;
    window.location.assign("/implementation");
  }
  function openLocations(event: MouseEvent<HTMLAnchorElement>) {
    if (
      setupDirty &&
      !window.confirm(
        "Discard the unreviewed clinic setup choice and open locations?",
      )
    )
      event.preventDefault();
  }
  return (
    <Stack
      spacing={3}
      component="section"
      aria-labelledby="implementation-practice-title"
    >
      <Box>
        <Button onClick={returnToList} sx={{ mb: 1 }}>
          Back to implementation clinics
        </Button>
        <Typography
          id="implementation-practice-title"
          component="h1"
          variant="h4"
        >
          {data.practice.name}
        </Typography>
        <Typography color="text.secondary">{data.practice.timezone}</Typography>
        <Alert severity="warning" variant="outlined" sx={{ mt: 2 }}>
          Operational readiness is pending. Finalizing this configuration does
          not approve clinic go-live or enable operational work.
        </Alert>
      </Box>
      <ClinicProfileSettings
        key={practiceId}
        practiceId={practiceId}
        configurationPath={`/api/implementation/practices/${practiceId}/configuration`}
        onDirtyChange={setSetupDirty}
      />
      <Divider />
      {data.configuration.active?.lifecycle_state === "finalized" ? (
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h5">
            Locations
          </Typography>
          <Typography color="text.secondary">
            Prepare clinic locations. Operational readiness remains pending.
          </Typography>
          <Button
            component="a"
            href={locationsPath}
            onClick={openLocations}
            sx={{ alignSelf: "flex-start" }}
          >
            Set up locations
          </Button>
        </Stack>
      ) : (
        <Typography color="text.secondary">
          Finalize the clinic composition before preparing locations.
        </Typography>
      )}
    </Stack>
  );
}

export function ImplementationConsole({ user }: { user: User }) {
  if (user.can_access_implementation !== true) return <ConsoleDenied />;
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  const locations = /^\/implementation\/practices\/([1-9]\d*)\/locations$/.exec(
    path,
  );
  if (locations) {
    const practiceId = Number(locations[1]);
    if (Number.isSafeInteger(practiceId))
      return <PracticeLocations practiceId={practiceId} />;
  }
  const detail = /^\/implementation\/practices\/([1-9]\d*)$/.exec(path);
  if (detail) {
    const practiceId = Number(detail[1]);
    if (Number.isSafeInteger(practiceId))
      return <PracticeDetail practiceId={practiceId} />;
  }
  return path === "/implementation" ? (
    <PracticeList />
  ) : (
    <Typography component="h1" variant="h4">
      Page not found.
    </Typography>
  );
}
