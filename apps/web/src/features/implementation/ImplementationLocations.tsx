import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ApiError, api } from "../../api/client";
import { LoadState, useResource } from "../../shared/ui";
import {
  emptySiteFormValue,
  SiteFormFields,
  siteFormValue,
  validateSiteForm,
  type SiteFormErrors,
  type SiteFormValue,
} from "../clinic/SiteFormFields";
import {
  freezeImplementationSiteCreate,
  freezeImplementationSitePatch,
  initialImplementationSiteCreateState,
  initialImplementationSitePatchState,
  recordImplementationSiteCreateFailure,
  recordImplementationSitePatchFailure,
  retryImplementationSiteCreate,
  retryImplementationSitePatch,
  type ImplementationSiteCreateState,
  type ImplementationSitePatchState,
} from "./implementationSiteMutation";
import {
  validImplementationSiteResponse,
  validImplementationSitesResponse,
  type ImplementationSite,
} from "./implementationSiteValidation";

type LocationEditor = {
  mode: "new" | "edit";
  siteId?: number;
  updatedAt?: string;
  base: SiteFormValue;
  value: SiteFormValue;
  warnings: SiteFormErrors;
};

function sameSiteValue(left: SiteFormValue, right: SiteFormValue) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function editorForSite(site: ImplementationSite): LocationEditor {
  const normalized = siteFormValue(site);
  return {
    mode: "edit",
    siteId: site.id,
    updatedAt: site.updated_at,
    base: normalized.value,
    value: normalized.value,
    warnings: normalized.warnings,
  };
}

function newEditor(): LocationEditor {
  const value = emptySiteFormValue();
  return {
    mode: "new",
    base: value,
    value,
    warnings: {},
  };
}

function displayUpdated(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function matchesCreatedSite(
  site: ImplementationSite,
  expected: { code: string; name: string; status: string },
) {
  return (
    site.code === expected.code &&
    site.name === expected.name &&
    site.status === expected.status
  );
}

/**
 * Unwired target-scoped location setup. The host must still gate this route on
 * a finalized composition; Rails remains authoritative for target ownership.
 */
export function ImplementationLocations({
  practiceId,
  onDirtyChange,
  onBack,
}: {
  practiceId: number;
  onDirtyChange?: (dirty: boolean) => void;
  onBack?: () => void;
}) {
  const path = `/api/implementation/practices/${practiceId}/sites`;
  const resource = useResource<unknown>(path);
  const data = validImplementationSitesResponse(resource.data, practiceId)
    ? resource.data
    : undefined;
  const [editor, setEditor] = useState<LocationEditor | undefined>();
  const [fieldErrors, setFieldErrors] = useState<SiteFormErrors>({});
  const [createState, setCreateState] = useState<ImplementationSiteCreateState>(
    initialImplementationSiteCreateState,
  );
  const [patchState, setPatchState] = useState<ImplementationSitePatchState>(
    initialImplementationSitePatchState,
  );
  const [patchReload, setPatchReload] = useState({
    awaiting: false,
    sawLoading: false,
    ready: false,
  });
  const [saveNotice, setSaveNotice] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const currentPracticeId = useRef(practiceId);
  const requestNumber = useRef(0);
  const mutationAbort = useRef<AbortController | undefined>(undefined);
  const navigationAccepted = useRef(false);

  useEffect(() => {
    currentPracticeId.current = practiceId;
    requestNumber.current += 1;
    mutationAbort.current?.abort();
    mutationAbort.current = undefined;
    setEditor(undefined);
    setFieldErrors({});
    setCreateState(initialImplementationSiteCreateState);
    setPatchState(initialImplementationSitePatchState);
    setPatchReload({ awaiting: false, sawLoading: false, ready: false });
    setSaveNotice(undefined);
    setSaving(false);
    return () => mutationAbort.current?.abort();
  }, [practiceId]);

  useEffect(() => {
    if (!data || editor) return;
    setEditor(data.sites[0] ? editorForSite(data.sites[0]) : newEditor());
  }, [data, editor]);

  useEffect(() => {
    if (!patchState.unknownAttempt) {
      if (patchReload.awaiting || patchReload.sawLoading || patchReload.ready)
        setPatchReload({ awaiting: false, sawLoading: false, ready: false });
      return;
    }
    if (!patchReload.awaiting) return;
    if (resource.data === undefined) {
      if (!patchReload.sawLoading)
        setPatchReload((current) => ({ ...current, sawLoading: true }));
      return;
    }
    if (patchReload.sawLoading && data && !patchReload.ready)
      setPatchReload((current) => ({ ...current, ready: true }));
  }, [
    data,
    patchReload.awaiting,
    patchReload.ready,
    patchReload.sawLoading,
    patchState.unknownAttempt,
    resource.data,
  ]);

  const hasMalformedHours = Boolean(editor?.warnings.operating_hours);
  const isDirty = Boolean(
    editor &&
    (!sameSiteValue(editor.value, editor.base) ||
      saving ||
      createState.unknownAttempt ||
      patchState.unknownAttempt),
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);
  useEffect(
    () => () => {
      onDirtyChange?.(false);
    },
    [onDirtyChange],
  );
  useEffect(() => {
    const confirmUnload = (event: BeforeUnloadEvent) => {
      if (!isDirty || navigationAccepted.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmUnload);
    return () => window.removeEventListener("beforeunload", confirmUnload);
  }, [isDirty]);

  function begin(next: LocationEditor) {
    if (isDirty) {
      const prompt =
        createState.unknownAttempt || patchState.unknownAttempt
          ? "A location write outcome is unconfirmed. Reconcile it before opening another location."
          : "Discard unsaved location changes?";
      if (
        createState.unknownAttempt ||
        patchState.unknownAttempt ||
        !window.confirm(prompt)
      )
        return;
    }
    setEditor(next);
    setFieldErrors({});
    setCreateState(initialImplementationSiteCreateState);
    setPatchState(initialImplementationSitePatchState);
    setSaveNotice(undefined);
  }

  function returnToSetup() {
    if (
      isDirty &&
      !window.confirm(
        "Discard unsaved location changes and return to clinic setup?",
      )
    )
      return;
    navigationAccepted.current = true;
    onDirtyChange?.(false);
    onBack?.();
  }

  function currentRequest(snapshot: {
    practiceId: number;
    siteId?: number;
    updatedAt?: string;
    requestNumber: number;
  }) {
    return (
      currentPracticeId.current === snapshot.practiceId &&
      requestNumber.current === snapshot.requestNumber &&
      (!snapshot.siteId || editor?.siteId === snapshot.siteId) &&
      (!snapshot.updatedAt || editor?.updatedAt === snapshot.updatedAt)
    );
  }

  async function save(retry?: "create" | "patch") {
    if (!editor || saving || hasMalformedHours) return;
    const errors = validateSiteForm(editor.value);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    const request = ++requestNumber.current;
    const snapshot = {
      practiceId,
      siteId: editor.siteId,
      updatedAt: editor.updatedAt,
      requestNumber: request,
    };
    const createAttempt =
      retry === "create"
        ? retryImplementationSiteCreate(createState)
        : freezeImplementationSiteCreate(editor.value, crypto.randomUUID());
    if (editor.mode === "new" && !createAttempt) {
      setFieldErrors({ code: "A site code and facility name are required." });
      return;
    }
    const patchAttempt =
      editor.mode === "edit" && editor.siteId && editor.updatedAt
        ? retry === "patch"
          ? retryImplementationSitePatch(patchState)
          : freezeImplementationSitePatch(
              editor.siteId,
              editor.updatedAt,
              editor.value,
              crypto.randomUUID(),
            )
        : undefined;
    if (editor.mode === "edit" && !patchAttempt) {
      setFieldErrors({ code: "A site code and facility name are required." });
      return;
    }

    const controller = new AbortController();
    mutationAbort.current?.abort();
    mutationAbort.current = controller;
    setSaving(true);
    setFieldErrors({});
    setSaveNotice(undefined);
    setCreateState((state) => ({ ...state, error: "" }));
    setPatchState((state) => ({ ...state, error: "" }));
    try {
      const result = await api<unknown>(
        editor.mode === "new" ? path : `${path}/${editor.siteId}`,
        editor.mode === "new"
          ? { method: "POST", body: createAttempt, signal: controller.signal }
          : {
              method: "PATCH",
              body: {
                site: patchAttempt!.site,
                expected_updated_at: patchAttempt!.expected_updated_at,
                idempotency_key: patchAttempt!.idempotency_key,
              },
              signal: controller.signal,
            },
      );
      if (!currentRequest(snapshot)) return;
      if (
        !validImplementationSiteResponse(
          result,
          snapshot.practiceId,
          snapshot.siteId,
        ) ||
        !result.can_access_implementation ||
        (editor.mode === "new" &&
          !matchesCreatedSite(result.site, createAttempt!.site)) ||
        (editor.mode === "edit" &&
          (Date.parse(result.site.updated_at) <=
            Date.parse(snapshot.updatedAt!) ||
            !matchesCreatedSite(result.site, patchAttempt!.site)))
      )
        throw new Error(
          "The location write could not be verified. Reload and reconcile before trying again.",
        );
      setEditor(editorForSite(result.site));
      setCreateState(initialImplementationSiteCreateState);
      setPatchState(initialImplementationSitePatchState);
      setPatchReload({ awaiting: false, sawLoading: false, ready: false });
      setSaveNotice("Location saved.");
      resource.refresh();
    } catch (cause) {
      if (controller.signal.aborted || !currentRequest(snapshot)) return;
      const status = cause instanceof ApiError ? cause.status : undefined;
      const message =
        cause instanceof Error
          ? cause.message
          : "The location write could not be confirmed.";
      if (editor.mode === "new")
        setCreateState((state) =>
          recordImplementationSiteCreateFailure(
            state,
            createAttempt!,
            status,
            message,
          ),
        );
      else
        setPatchState((state) =>
          recordImplementationSitePatchFailure(
            state,
            patchAttempt!,
            status,
            message,
          ),
        );
    } finally {
      if (currentRequest(snapshot)) setSaving(false);
    }
  }

  function useServerVersion() {
    if (!data || !patchState.unknownAttempt || !patchReload.ready) return;
    const serverSite = data.sites.find(
      (site) => site.id === patchState.unknownAttempt?.site_id,
    );
    if (!serverSite) return;
    setEditor(editorForSite(serverSite));
    setPatchState(initialImplementationSitePatchState);
    setPatchReload({ awaiting: false, sawLoading: false, ready: false });
    setFieldErrors({});
  }

  function reloadForPatchReconciliation() {
    setPatchReload({ awaiting: true, sawLoading: false, ready: false });
    resource.refresh();
  }

  if (resource.data === undefined)
    return (
      <section aria-labelledby="implementation-locations-title">
        <Typography
          id="implementation-locations-title"
          component="h1"
          variant="h4"
        >
          Locations
        </Typography>
        <LoadState error={resource.error} />
        {resource.error && (
          <Button onClick={resource.refresh}>Reload locations</Button>
        )}
      </section>
    );
  if (!data || !data.can_access_implementation)
    return (
      <section aria-labelledby="implementation-locations-title">
        <Typography
          id="implementation-locations-title"
          component="h1"
          variant="h4"
        >
          Locations
        </Typography>
        <Alert severity="warning" sx={{ mt: 2 }}>
          The selected clinic locations could not be verified for
          implementation.
        </Alert>
        <Button sx={{ mt: 2 }} onClick={resource.refresh}>
          Reload locations
        </Button>
      </section>
    );

  return (
    <Stack
      component="section"
      spacing={3}
      aria-labelledby="implementation-locations-title"
    >
      <div>
        {onBack && (
          <Button type="button" onClick={returnToSetup} sx={{ mb: 1 }}>
            Back to clinic setup
          </Button>
        )}
        <Typography
          id="implementation-locations-title"
          component="h1"
          variant="h4"
        >
          Locations
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          Prepare location records for this finalized clinic composition.
          Operational readiness remains pending.
        </Typography>
      </div>
      <Alert severity="warning" variant="outlined">
        Location setup does not approve clinic go-live or operational work.
      </Alert>
      <Stack direction={{ xs: "column", md: "row" }} spacing={3}>
        <Paper variant="outlined" sx={{ flex: "0 1 280px", p: 2 }}>
          <Stack spacing={1}>
            <Typography component="h2" variant="h6">
              Clinic locations
            </Typography>
            <Button
              variant={editor?.mode === "new" ? "contained" : "outlined"}
              onClick={() => begin(newEditor())}
              disabled={Boolean(
                createState.unknownAttempt || patchState.unknownAttempt,
              )}
            >
              Add location
            </Button>
            {data.sites.map((site) => (
              <Button
                key={site.id}
                variant={editor?.siteId === site.id ? "contained" : "text"}
                color="inherit"
                sx={{ justifyContent: "flex-start", textAlign: "left" }}
                disabled={Boolean(
                  createState.unknownAttempt || patchState.unknownAttempt,
                )}
                onClick={() => begin(editorForSite(site))}
              >
                <span>
                  <strong>{site.name}</strong>
                  <br />
                  <small>{site.code}</small>
                </span>
              </Button>
            ))}
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ flex: "1 1 0", minWidth: 0, p: 2.5 }}>
          {!editor ? (
            <LoadState />
          ) : (
            <LocationEditorForm
              editor={editor}
              setEditor={setEditor}
              errors={fieldErrors}
              disabled={saving}
              malformedHours={hasMalformedHours}
              createState={createState}
              patchState={patchState}
              saveNotice={saveNotice}
              onSave={save}
              onRefresh={resource.refresh}
              onReconcilePatch={reloadForPatchReconciliation}
              patchReconciled={patchReload.ready}
              onUseServerVersion={useServerVersion}
            />
          )}
        </Paper>
      </Stack>
    </Stack>
  );
}

function LocationEditorForm({
  editor,
  setEditor,
  errors,
  disabled,
  malformedHours,
  createState,
  patchState,
  saveNotice,
  onSave,
  onRefresh,
  onReconcilePatch,
  patchReconciled,
  onUseServerVersion,
}: {
  editor: LocationEditor;
  setEditor: Dispatch<SetStateAction<LocationEditor | undefined>>;
  errors: SiteFormErrors;
  disabled: boolean;
  malformedHours: boolean;
  createState: ImplementationSiteCreateState;
  patchState: ImplementationSitePatchState;
  saveNotice?: string;
  onSave: (retry?: "create" | "patch") => Promise<void>;
  onRefresh: () => void;
  onReconcilePatch: () => void;
  patchReconciled: boolean;
  onUseServerVersion: () => void;
}) {
  const uncertainCreate = createState.unknownAttempt;
  const uncertainPatch = patchState.unknownAttempt;
  return (
    <Stack
      component="form"
      spacing={3}
      onSubmit={(event) => {
        event.preventDefault();
        if (uncertainCreate) void onSave("create");
        else if (uncertainPatch) void onSave("patch");
        else void onSave();
      }}
    >
      <div>
        <Typography component="h2" variant="h5">
          {editor.mode === "new" ? "Add location" : "Location profile"}
        </Typography>
        {editor.updatedAt && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Last saved {displayUpdated(editor.updatedAt)}
          </Typography>
        )}
      </div>
      {malformedHours && (
        <Alert severity="warning">
          {editor.warnings.operating_hours} Reload the server record before
          saving so this screen does not overwrite malformed hours.
        </Alert>
      )}
      {saveNotice && (
        <Alert severity="success" role="status">
          {saveNotice}
        </Alert>
      )}
      {createState.error && (
        <Alert severity={uncertainCreate ? "warning" : "error"}>
          {createState.error}
        </Alert>
      )}
      {patchState.error && (
        <Alert
          severity={uncertainPatch ? "warning" : "error"}
          action={
            !uncertainPatch ? (
              <Button type="button" color="inherit" onClick={onRefresh}>
                Reload locations
              </Button>
            ) : undefined
          }
        >
          {patchState.error}
        </Alert>
      )}
      {uncertainCreate && (
        <Alert
          severity="warning"
          action={
            <Button type="button" color="inherit" onClick={onRefresh}>
              Refresh locations
            </Button>
          }
        >
          The create outcome is unconfirmed. Reconcile the target or retry the
          exact request. A matching list record is not proof of recovery.
        </Alert>
      )}
      {uncertainPatch && (
        <Alert
          severity="warning"
          action={
            <Button type="button" color="inherit" onClick={onReconcilePatch}>
              Reload to reconcile
            </Button>
          }
        >
          The update outcome is unconfirmed. This screen will not replay a
          conditional update automatically.
        </Alert>
      )}
      <SiteFormFields
        value={editor.value}
        onChange={(value) =>
          setEditor((current) => current && { ...current, value })
        }
        disabled={
          disabled ||
          malformedHours ||
          Boolean(uncertainCreate || uncertainPatch)
        }
        errors={errors}
      />
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
        {uncertainCreate ? (
          <Button
            variant="contained"
            type="button"
            disabled={disabled || malformedHours}
            onClick={() => void onSave("create")}
          >
            Retry exact request
          </Button>
        ) : uncertainPatch ? (
          <>
            <Button
              type="button"
              variant="contained"
              disabled={disabled || malformedHours}
              onClick={() => void onSave("patch")}
            >
              Retry exact update
            </Button>
            <Button
              type="button"
              disabled={!patchReconciled}
              onClick={onUseServerVersion}
            >
              Use refreshed server version
            </Button>
          </>
        ) : (
          <Button
            type="submit"
            variant="contained"
            disabled={disabled || malformedHours}
          >
            {editor.mode === "new" ? "Save location" : "Save changes"}
          </Button>
        )}
        {editor.mode === "edit" && (
          <Chip
            size="small"
            label="Operational readiness pending"
            color="warning"
          />
        )}
      </Stack>
    </Stack>
  );
}
