import { useEffect, useMemo, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import TuneOutlinedIcon from "@mui/icons-material/TuneOutlined";
import type {
  ClinicModuleOverrides,
  ClinicPlatformConfiguration,
  ClinicPlatformPreview,
} from "../../api/contracts";
import { api } from "../../api/client";
import { Card, LoadState, useResource } from "../../shared/ui";
import {
  validPlatformConfiguration,
  validPlatformPreviewResponse,
} from "./clinicProfileValidation";
export { validPlatformConfiguration } from "./clinicProfileValidation";

function profileName(configuration: ClinicPlatformConfiguration, key: string) {
  return (
    configuration.available_profiles.find((profile) => profile.key === key)
      ?.name ?? key
  );
}

function moduleName(configuration: ClinicPlatformConfiguration, key: string) {
  return (
    configuration.modules.find((module) => module.key === key)?.name ?? key
  );
}

function sameOverrides(
  left: ClinicModuleOverrides,
  right: ClinicModuleOverrides,
) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => left[key] === right[key]);
}

function derivedOverrides(
  baseline: Record<string, boolean>,
  selected: Record<string, boolean>,
  configurableKeys: string[],
): ClinicModuleOverrides {
  return Object.fromEntries(
    configurableKeys
      .filter((key) => baseline[key] !== selected[key])
      .map((key) => [key, selected[key]]),
  );
}

export function ClinicProfileSettings({
  practiceId,
  configurationPath = "/api/clinic/platform_configuration",
  onDirtyChange,
}: {
  practiceId: number;
  /**
   * The server-scoped configuration resource. The implementation console uses
   * its own target-scoped route; clinic settings keeps the current-practice
   * route. A caller must still supply the expected practice id below.
   */
  configurationPath?: string;
  /** Lets a host protect a document navigation from discarding a draft choice. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const resource = useResource<unknown>(configurationPath);
  const configuration = validPlatformConfiguration(resource.data, practiceId)
    ? resource.data
    : undefined;
  const [selectedKey, setSelectedKey] = useState(
    configuration?.active.profile_key ?? "",
  );
  const [setupOverrides, setSetupOverrides] = useState<ClinicModuleOverrides>(
    configuration?.active.module_overrides ?? {},
  );
  const [dialog, setDialog] = useState<"draft" | "finalize" | null>(null);
  const [preview, setPreview] = useState<ClinicPlatformPreview>();
  const [previewError, setPreviewError] = useState("");
  const [reason, setReason] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const inFlight = useRef(false);
  const previewRequest = useRef(0);
  const previewAbort = useRef<AbortController | undefined>(undefined);
  const dirty = useRef(false);
  const active = configuration?.active;

  function reportDirty(value: boolean) {
    if (dirty.current === value) return;
    dirty.current = value;
    onDirtyChange?.(value);
  }

  useEffect(() => {
    if (!active) return;
    setSelectedKey(active.profile_key);
    setSetupOverrides(active.module_overrides);
    setDialog(null);
    setPreview(undefined);
    setPreviewError("");
    setReason("");
    setSaveError("");
    setNeedsReload(false);
    reportDirty(false);
  }, [active?.id, active?.profile_key, active?.module_overrides]);
  useEffect(
    () => () => {
      previewAbort.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      onDirtyChange?.(false);
    },
    [onDirtyChange],
  );
  useEffect(() => {
    const confirmUnload = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmUnload);
    return () => window.removeEventListener("beforeunload", confirmUnload);
  }, []);

  const selected = useMemo(
    () =>
      configuration?.available_profiles.find(
        (profile) => profile.key === selectedKey,
      ),
    [configuration, selectedKey],
  );

  if (resource.data === undefined)
    return (
      <section className="clinic-settings clinic-profile-settings">
        <Card title="Clinic composition">
          <LoadState error={resource.error} />
          {resource.error && (
            <Button onClick={resource.refresh}>Reload clinic composition</Button>
          )}
        </Card>
      </section>
    );

  if (!configuration || !active)
    return (
      <section className="clinic-settings clinic-profile-settings">
        <Card title="Clinic composition">
          <LoadState error="Unable to verify this clinic composition. Reload and check your signed-in clinic." />
          <Button onClick={resource.refresh}>Reload clinic composition</Button>
        </Card>
      </section>
    );

  const activeProfile = configuration.available_profiles.find(
    (profile) => profile.key === active.profile_key,
  )!;
  const activeSnapshot = active;
  const canManageSetup = configuration.can_manage_setup;
  const isDraft = active.lifecycle_state === "draft";
  const scheduling = active.settings.scheduling;
  const configurableModules = configuration.modules.filter(
    (module) => module.configurable,
  );
  const selectedModules = selected
    ? { ...selected.modules, ...setupOverrides }
    : undefined;
  const selectedOverrides =
    selected && selectedModules
      ? derivedOverrides(
          selected.modules,
          selectedModules,
          configurableModules.map((module) => module.key),
        )
      : {};
  const setupChanged = selected
    ? selected.key !== active.profile_key ||
      !sameOverrides(selectedOverrides, active.module_overrides)
    : false;

  function cancelPreview() {
    previewRequest.current += 1;
    previewAbort.current?.abort();
    previewAbort.current = undefined;
  }

  function selectProfile(key: string) {
    cancelPreview();
    setSelectedKey(key);
    setSetupOverrides({});
    setPreview(undefined);
    setPreviewError("");
    setSaveError("");
    reportDirty(key !== activeSnapshot.profile_key);
  }

  function closeDialog() {
    if (saving) return;
    cancelPreview();
    setDialog(null);
    setPreview(undefined);
    setPreviewError("");
  }

  async function openDraftReview() {
    if (
      !selected ||
      !setupChanged ||
      !canManageSetup ||
      !isDraft ||
      needsReload ||
      inFlight.current
    )
      return;
    cancelPreview();
    const requestId = previewRequest.current + 1;
    previewRequest.current = requestId;
    const abort = new AbortController();
    previewAbort.current = abort;
    const requestProfileKey = selected.key;
    const requestOverrides = selectedOverrides;
    setDialog("draft");
    setPreview(undefined);
    setPreviewError("");
    setReason("");
    setSaveError("");
    try {
      const result = await api<unknown>(
        `${configurationPath}/preview`,
        {
          method: "POST",
          signal: abort.signal,
          body: {
            profile_key: requestProfileKey,
            module_overrides: requestOverrides,
            expected_configuration_version_id: activeSnapshot.id,
          },
        },
      );
      if (abort.signal.aborted || previewRequest.current !== requestId) return;
      if (
        !validPlatformPreviewResponse(result, practiceId) ||
        result.active.id !== activeSnapshot.id ||
        result.active.lifecycle_state !== "draft" ||
        result.preview.profile_key !== requestProfileKey ||
        !sameOverrides(result.preview.module_overrides, requestOverrides)
      )
        throw new Error(
          "The server could not verify this setup preview. Reload before trying again.",
        );
      setPreview(result.preview);
    } catch (error) {
      if (abort.signal.aborted || previewRequest.current !== requestId) return;
      setPreviewError(
        error instanceof Error
          ? error.message
          : "Unable to load the setup preview. Reload before trying again.",
      );
    }
  }

  async function saveDraft() {
    if (
      !selected ||
      !preview ||
      !setupChanged ||
      !canManageSetup ||
      !isDraft ||
      needsReload ||
      inFlight.current
    )
      return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setSaveError("Enter a reason for this setup revision.");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await api<unknown>(configurationPath, {
        method: "PATCH",
        body: {
          profile_key: preview.profile_key,
          module_overrides: preview.module_overrides,
          expected_configuration_version_id: activeSnapshot.id,
          reason: trimmedReason,
        },
      });
      if (
        !validPlatformConfiguration(result, practiceId) ||
        result.active.lifecycle_state !== "draft" ||
        result.active.id === activeSnapshot.id ||
        result.active.version_number !== activeSnapshot.version_number + 1 ||
        result.active.profile_key !== preview.profile_key ||
        !sameOverrides(result.active.module_overrides, preview.module_overrides)
      )
        throw new Error(
          "The saved setup could not be verified. Reload before making another change.",
        );
      window.location.reload();
    } catch (error) {
      setNeedsReload(true);
      setSaveError(
        error instanceof Error
          ? error.message
          : "The setup save could not be confirmed. Reload the saved composition before trying again.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  async function finalizeSetup() {
    if (
      !canManageSetup ||
      !isDraft ||
      needsReload ||
      inFlight.current
    )
      return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setSaveError("Enter a reason for finalizing this clinic setup.");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await api<unknown>(
        `${configurationPath}/finalize`,
        {
          method: "POST",
          body: {
            expected_configuration_version_id: activeSnapshot.id,
            reason: trimmedReason,
          },
        },
      );
      if (
        !validPlatformConfiguration(result, practiceId) ||
        result.active.lifecycle_state !== "finalized" ||
        result.active.id === activeSnapshot.id ||
        result.active.version_number !== activeSnapshot.version_number + 1
      )
        throw new Error(
          "The final setup could not be verified. Reload before taking another action.",
        );
      window.location.reload();
    } catch (error) {
      setNeedsReload(true);
      setSaveError(
        error instanceof Error
          ? error.message
          : "The finalization could not be confirmed. Reload the saved composition before trying again.",
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      id="clinic-profile"
      className="clinic-settings clinic-profile-settings"
      aria-label="Clinic composition"
    >
      <Card title="Clinic composition">
        <div className="clinic-profile-heading">
          <div>
            <Typography component="p" variant="body2" color="text.secondary">
              {isDraft ? "Setup draft" : "Finalized setup"} · version{" "}
              {active.version_number}
            </Typography>
            <Typography component="p" variant="h6">
              {activeProfile.name}
            </Typography>
            <Typography component="p" color="text.secondary">
              {activeProfile.summary}
            </Typography>
          </div>
          <Chip
            icon={<TuneOutlinedIcon />}
            label={isDraft ? "Setup in progress" : "Setup finalized"}
            color={isDraft ? "warning" : "success"}
            variant="outlined"
          />
        </div>

        <dl className="clinic-profile-policy">
          <div>
            <dt>Appointment duration</dt>
            <dd>
              {scheduling.minimum_duration_minutes}–
              {scheduling.maximum_duration_minutes} minutes
            </dd>
          </div>
          <div>
            <dt>Room requirement</dt>
            <dd>
              {scheduling.room_mode === "required" ? "Required" : "Optional"}
            </dd>
          </div>
          <div>
            <dt>Policy version</dt>
            <dd>{scheduling.policy_version}</dd>
          </div>
        </dl>

        {canManageSetup && isDraft ? (
          <>
            <Divider />
            <div className="clinic-profile-section-heading">
              <div>
                <Typography component="h3" variant="h6">
                  Compose this clinic before use
                </Typography>
                <Typography color="text.secondary">
                  Choose a supported starting profile and the available setup
                  option. The server calculates the review before a draft is
                  saved.
                </Typography>
              </div>
            </div>
            <FormControl fullWidth disabled={needsReload || saving}>
              <FormLabel id="clinic-profile-options-label">
                Supported starting profiles
              </FormLabel>
              <RadioGroup
                aria-labelledby="clinic-profile-options-label"
                value={selectedKey}
                onChange={(event) => selectProfile(event.target.value)}
                className="clinic-profile-options"
              >
                {configuration.available_profiles.map((profile) => {
                  const isActive = profile.key === active.profile_key;
                  const policy = profile.settings.scheduling;
                  return (
                    <Paper
                      key={profile.key}
                      variant="outlined"
                      className="clinic-profile-option"
                      data-selected={selectedKey === profile.key ? "true" : "false"}
                    >
                      <FormControlLabel
                        value={profile.key}
                        control={<Radio />}
                        label={
                          <Box className="clinic-profile-option-copy">
                            <span className="clinic-profile-option-title">
                              <strong>{profile.name}</strong>
                              {isActive && <Chip label="Current draft" size="small" />}
                            </span>
                            <span className="clinic-profile-option-summary">
                              {profile.summary}
                            </span>
                            <span className="clinic-profile-option-detail">
                              {policy.minimum_duration_minutes}–
                              {policy.maximum_duration_minutes} minute appointments
                            </span>
                          </Box>
                        }
                      />
                    </Paper>
                  );
                })}
              </RadioGroup>
            </FormControl>

            {selectedModules && configurableModules.length > 0 && (
              <Box className="clinic-profile-module-overrides">
                <Typography component="h4" variant="subtitle2">
                  Supported setup options
                </Typography>
                {configurableModules.map((module) => (
                  <FormControlLabel
                    key={module.key}
                    control={
                      <Switch
                        checked={selectedModules[module.key] === true}
                        onChange={(event) => {
                          cancelPreview();
                          setSetupOverrides((current) => ({
                            ...current,
                            [module.key]: event.target.checked,
                          }));
                          if (selected) {
                            const nextModules = {
                              ...selected.modules,
                              ...setupOverrides,
                              [module.key]: event.target.checked,
                            };
                            const nextOverrides = derivedOverrides(
                              selected.modules,
                              nextModules,
                              configurableModules.map((item) => item.key),
                            );
                            reportDirty(
                              selected.key !== activeSnapshot.profile_key ||
                                !sameOverrides(
                                  nextOverrides,
                                  activeSnapshot.module_overrides,
                                ),
                            );
                          }
                          setPreview(undefined);
                          setPreviewError("");
                          setSaveError("");
                        }}
                        disabled={needsReload || saving}
                      />
                    }
                    label={
                      <Box>
                        <Typography component="span" sx={{ fontWeight: 600 }}>
                          Include {module.name}
                        </Typography>
                        <Typography component="span" color="text.secondary" sx={{ display: "block" }}>
                          {module.description}
                        </Typography>
                      </Box>
                    }
                  />
                ))}
              </Box>
            )}

            <div className="clinic-profile-review-action">
              <Button
                variant="contained"
                disabled={!setupChanged || needsReload || saving}
                onClick={() => void openDraftReview()}
              >
                Review setup change
              </Button>
              {!setupChanged && (
                <Typography variant="body2" color="text.secondary">
                  Choose a different profile or inventory setting to review a
                  setup revision.
                </Typography>
              )}
            </div>
          </>
        ) : (
          <Alert severity="info" variant="outlined" sx={{ mt: 3 }}>
            {isDraft
              ? "Only an authorized implementation user can compose or finalize this clinic setup."
              : "This clinic setup is finalized and shown here as a read-only summary."}
          </Alert>
        )}
        {needsReload && (
          <Alert
            severity="warning"
            sx={{ mt: 2 }}
            action={
              <Button color="inherit" onClick={() => window.location.reload()}>
                Reload saved setup
              </Button>
            }
          >
            Check the saved clinic composition before making another request.
            The previous request may have succeeded.
          </Alert>
        )}

        <Divider />
        <div className="clinic-profile-section-heading">
          <div>
            <Typography component="h3" variant="h6">
              Included modules
            </Typography>
            <Typography color="text.secondary">
              {configuration.modules.filter((module) => active.modules[module.key])
                .length} of {configuration.modules.length} supported modules are
              included in this {isDraft ? "draft" : "finalized"} composition.
            </Typography>
          </div>
        </div>
        <List className="clinic-module-list" aria-label="Clinic module composition">
          {configuration.modules.map((module) => {
            const enabled = active.modules[module.key] === true;
            return (
              <ListItem key={module.key} divider>
                <ListItemText
                  primary={module.name}
                  secondary={
                    <Box component="span">
                      <Typography component="span" variant="body2" sx={{ display: "block" }}>
                        {module.description}
                      </Typography>
                      {isDraft && !module.configurable && module.locked_reason && (
                        <Typography component="span" variant="body2" sx={{ display: "block" }}>
                          Setup locked: {module.locked_reason}
                        </Typography>
                      )}
                    </Box>
                  }
                />
                <Chip
                  label={enabled ? "Included" : "Not included"}
                  color={enabled ? "success" : "default"}
                  variant="outlined"
                  size="small"
                />
              </ListItem>
            );
          })}
        </List>

        {canManageSetup && isDraft && (
          <>
            <Divider />
            <div className="clinic-profile-section-heading">
              <div>
                <Typography component="h3" variant="h6">
                  Finalize clinic setup
                </Typography>
                <Typography color="text.secondary">
                  Finalization locks this composition. It does not approve
                  operational use or clinic go-live.
                </Typography>
              </div>
            </div>
            <Button
              variant="outlined"
              color="warning"
              disabled={needsReload || saving}
              onClick={() => {
                cancelPreview();
                setDialog("finalize");
                setReason("");
                setSaveError("");
              }}
            >
              Review finalization
            </Button>
          </>
        )}

        <Divider />
        <div className="clinic-profile-section-heading">
          <div>
            <Typography component="h3" variant="h6">
              Configuration history
            </Typography>
            <Typography color="text.secondary">
              Showing up to 10 saved setup versions and their recorded reasons.
            </Typography>
          </div>
        </div>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Clinic configuration history">
            <TableHead>
              <TableRow>
                <TableCell>Version</TableCell>
                <TableCell>Profile</TableCell>
                <TableCell>Saved</TableCell>
                <TableCell>Reason</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {configuration.history.map((version) => (
                <TableRow key={version.id}>
                  <TableCell>
                    {version.version_number}
                    {version.active ? " · Current" : ""}
                  </TableCell>
                  <TableCell>{profileName(configuration, version.profile_key)}</TableCell>
                  <TableCell>
                    {new Intl.DateTimeFormat(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(version.activated_at))}
                  </TableCell>
                  <TableCell>{version.reason}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      <Dialog
        open={dialog !== null}
        onClose={closeDialog}
        fullWidth
        maxWidth="sm"
        aria-labelledby="clinic-profile-review-title"
        aria-describedby="clinic-profile-review-description"
      >
        <DialogTitle id="clinic-profile-review-title">
          {dialog === "finalize"
            ? "Review clinic setup finalization"
            : "Review clinic setup revision"}
        </DialogTitle>
        <DialogContent>
          {dialog === "finalize" ? (
            <DialogContentText id="clinic-profile-review-description">
              Finalize version {active.version_number + 1} using the current
              {" "}{activeProfile.name} composition. Clinic settings will show
              this composition as read-only afterward.
            </DialogContentText>
          ) : preview ? (
            <>
              <DialogContentText id="clinic-profile-review-description">
                The server calculated this proposed setup from the selected
                profile and supported inventory option. Saving creates draft
                version {active.version_number + 1}.
              </DialogContentText>
              <TableContainer sx={{ my: 2 }}>
                <Table size="small" aria-label="Proposed setup changes">
                  <TableHead>
                    <TableRow>
                      <TableCell>Composition</TableCell>
                      <TableCell>Current</TableCell>
                      <TableCell>Proposed</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    <TableRow>
                      <TableCell component="th" scope="row">
                        Profile
                      </TableCell>
                      <TableCell>{activeProfile.name}</TableCell>
                      <TableCell>{profileName(configuration, preview.profile_key)}</TableCell>
                    </TableRow>
                    {configuration.modules.map((module) =>
                      active.modules[module.key] !== preview.modules[module.key] ? (
                        <TableRow key={module.key}>
                          <TableCell component="th" scope="row">
                            {module.name}
                          </TableCell>
                          <TableCell>
                            {active.modules[module.key]
                              ? "Included"
                              : "Not included"}
                          </TableCell>
                          <TableCell>
                            {preview.modules[module.key]
                              ? "Included"
                              : "Not included"}
                          </TableCell>
                        </TableRow>
                      ) : null,
                    )}
                    <TableRow>
                      <TableCell component="th" scope="row">
                        Appointment length
                      </TableCell>
                      <TableCell>
                        {scheduling.minimum_duration_minutes}–
                        {scheduling.maximum_duration_minutes} min
                      </TableCell>
                      <TableCell>
                        {preview.settings.scheduling.minimum_duration_minutes}–
                        {preview.settings.scheduling.maximum_duration_minutes} min
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>
              {preview.impact.disabled_modules.length > 0 && (
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  This pre-use draft will not include{" "}
                  {preview.impact.disabled_modules
                    .map((key) => moduleName(configuration, key))
                    .join(", ")}.
                </Alert>
              )}
              {preview.impact.enabled_modules.length > 0 && (
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  This pre-use draft will include{" "}
                  {preview.impact.enabled_modules
                    .map((key) => moduleName(configuration, key))
                    .join(", ")}.
                </Alert>
              )}
            </>
          ) : previewError ? (
            <Alert severity="error">{previewError}</Alert>
          ) : (
            <LoadState />
          )}

          {(dialog === "finalize" || preview) && (
            <TextField
              autoFocus
              fullWidth
              multiline
              minRows={3}
              margin="normal"
              label={
                dialog === "finalize"
                  ? "Reason for finalization"
                  : "Reason for setup revision"
              }
              value={reason}
              disabled={saving || needsReload}
              onChange={(event) => {
                setReason(event.target.value);
                setSaveError("");
              }}
              slotProps={{ htmlInput: { maxLength: 500 } }}
              required
              helperText={`${reason.length}/500 · Saved in immutable clinic configuration history.`}
            />
          )}
          {saveError && <Alert severity="error">{saveError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>
            Cancel
          </Button>
          {dialog === "finalize" ? (
            <Button
              variant="contained"
              color="warning"
              onClick={() => void finalizeSetup()}
              disabled={saving || needsReload || !reason.trim()}
            >
              {saving ? "Finalizing…" : "Finalize clinic setup"}
            </Button>
          ) : (
            <Button
              variant="contained"
              onClick={() => void saveDraft()}
              disabled={saving || needsReload || !preview || !reason.trim()}
            >
              {saving ? "Saving…" : "Save setup draft"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </section>
  );
}
