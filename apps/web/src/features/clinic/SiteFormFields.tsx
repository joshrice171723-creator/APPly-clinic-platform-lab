import {
  AddOutlined as AddOutlinedIcon,
  DeleteOutlined as DeleteOutlineIcon,
} from "@mui/icons-material";
import { useEffect, useId, useRef } from "react";
import {
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type {
  ClinicSite,
  SiteHourException,
  SiteOperatingHour,
} from "../../api/contracts";

export const SITE_DAYS = [
  [0, "Sunday"],
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
] as const;

export type SiteOperatingHourInput = Omit<SiteOperatingHour, "id"> & {
  id?: number;
};
export type SiteHourExceptionInput = Omit<SiteHourException, "id"> & {
  id?: number;
};
export type SiteFormValue = Omit<
  ClinicSite,
  "id" | "name" | "status" | "operating_hours" | "hour_exceptions"
> & {
  id?: number;
  name: string;
  status: NonNullable<ClinicSite["status"]>;
  operating_hours: SiteOperatingHourInput[];
  hour_exceptions: SiteHourExceptionInput[];
};

/** Field keys include `operating_hours.<day>` and `hour_exceptions.<index>`. */
export type SiteFormErrors = Readonly<Record<string, string | undefined>>;
export type SiteFormNormalization = {
  value: SiteFormValue;
  /** Host these warnings alongside validation errors; do not silently rewrite malformed API data. */
  warnings: SiteFormErrors;
};

const fieldSx = { flex: "1 1 260px", minWidth: 0 };
const hourTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function defaultSiteHours(): SiteOperatingHourInput[] {
  return SITE_DAYS.map(([day]) => ({
    day_of_week: day,
    closed: day === 0 || day === 6,
    open_time: day === 0 || day === 6 ? null : "08:00",
    close_time: day === 0 || day === 6 ? null : "17:00",
  }));
}

export function emptySiteFormValue(): SiteFormValue {
  return {
    code: "",
    name: "",
    status: "draft",
    timezone_override: null,
    address_line1: null,
    address_line2: null,
    city: null,
    state: null,
    postal_code: null,
    country: "US",
    phone: null,
    contact_name: null,
    contact_email: null,
    operating_hours: defaultSiteHours(),
    hour_exceptions: [],
  };
}

export function siteFormValue(site: ClinicSite): SiteFormNormalization {
  const warnings: Record<string, string> = {};
  const sourceHours = site.operating_hours;
  const hoursByDay = new Map<number, SiteOperatingHourInput>();
  let malformedHours = false;

  for (const hour of sourceHours ?? []) {
    if (
      !Number.isInteger(hour.day_of_week) ||
      hour.day_of_week < 0 ||
      hour.day_of_week > 6 ||
      hoursByDay.has(hour.day_of_week)
    ) {
      malformedHours = true;
      continue;
    }
    hoursByDay.set(hour.day_of_week, { ...hour });
  }
  if (sourceHours && (malformedHours || hoursByDay.size !== SITE_DAYS.length))
    warnings.operating_hours =
      "Saved operating hours were incomplete or malformed. Missing days use defaults; review before saving.";

  const defaultsByDay = new Map(
    defaultSiteHours().map((hour) => [hour.day_of_week, hour]),
  );
  return {
    value: {
      ...site,
      name: site.name ?? site.code,
      status: site.status ?? "draft",
      operating_hours: SITE_DAYS.map(
        ([day]) => hoursByDay.get(day) ?? { ...defaultsByDay.get(day)! },
      ),
      hour_exceptions: (site.hour_exceptions ?? []).map((item) => ({
        ...item,
      })),
    },
    warnings,
  };
}

/**
 * Mirrors the local shape checks before a caller submits. Rails remains the
 * authority for all persistence, target ownership, and setup lifecycle rules.
 */
export function validateSiteForm(value: SiteFormValue): SiteFormErrors {
  const errors: Record<string, string> = {};
  const required = (
    field: keyof SiteFormValue,
    label: string,
    maximum: number,
  ) => {
    const text = value[field];
    if (typeof text !== "string" || !text.trim())
      errors[field] = `${label} is required.`;
    else if (text.length > maximum)
      errors[field] = `${label} must be ${maximum} characters or fewer.`;
  };
  const optional = (
    field: keyof SiteFormValue,
    label: string,
    maximum: number,
  ) => {
    const text = value[field];
    if (typeof text === "string" && text.length > maximum)
      errors[field] = `${label} must be ${maximum} characters or fewer.`;
  };

  required("name", "Facility name", 120);
  required("code", "Site code", 80);
  optional("timezone_override", "Timezone", 80);
  optional("address_line1", "Address line 1", 120);
  optional("address_line2", "Address line 2", 120);
  optional("city", "City", 120);
  optional("state", "State", 120);
  optional("postal_code", "Postal code", 30);
  optional("phone", "Main phone", 40);
  optional("contact_name", "Point of contact", 120);
  optional("contact_email", "Contact email", 320);

  if (value.country && value.country.length !== 2)
    errors.country = "Country must use a two-letter code.";

  if (value.status === "active") {
    for (const [field, label] of [
      ["address_line1", "Address line 1"],
      ["city", "City"],
      ["state", "State"],
      ["postal_code", "Postal code"],
      ["country", "Country"],
    ] as const) {
      if (!value[field]?.trim())
        errors[field] = `${label} is required for an active site.`;
    }
  }

  const days = new Set<number>();
  for (const hour of value.operating_hours) {
    const key = `operating_hours.${hour.day_of_week}`;
    if (
      !Number.isInteger(hour.day_of_week) ||
      hour.day_of_week < 0 ||
      hour.day_of_week > 6
    )
      errors[key] = "Select a valid day.";
    else if (days.has(hour.day_of_week))
      errors[key] = "Each day can appear only once.";
    else days.add(hour.day_of_week);

    if (
      !hour.closed &&
      (!hour.open_time ||
        !hour.close_time ||
        !hourTime.test(hour.open_time) ||
        !hourTime.test(hour.close_time) ||
        hour.open_time >= hour.close_time)
    )
      errors[key] =
        "Opening and closing times must be valid, with closing later than opening.";
  }
  if (days.size !== SITE_DAYS.length)
    errors.operating_hours = "Enter one operating-hours row for each day.";

  const exceptionDates = new Set<string>();
  for (const [index, exception] of value.hour_exceptions.entries()) {
    const key = `hour_exceptions.${index}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exception.date))
      errors[key] = "Enter a valid exception date.";
    else if (exceptionDates.has(exception.date))
      errors[key] = "Each exception date can appear only once.";
    else exceptionDates.add(exception.date);
    if (
      !exception.closed &&
      (!exception.open_time ||
        !exception.close_time ||
        !hourTime.test(exception.open_time) ||
        !hourTime.test(exception.close_time) ||
        exception.open_time >= exception.close_time)
    )
      errors[key] =
        "Opening and closing times must be valid, with closing later than opening.";
    if ((exception.reason ?? "").length > 200)
      errors[key] = "Exception reason must be 200 characters or fewer.";
  }

  return errors;
}

function nullableText(value: string): string | null {
  return value || null;
}

export function SiteFormFields({
  value,
  onChange,
  disabled = false,
  errors = {},
}: {
  value: SiteFormValue;
  onChange: (value: SiteFormValue) => void;
  disabled?: boolean;
  errors?: SiteFormErrors;
}) {
  const statusLabelId = useId();
  const fieldGroupId = useId();
  const exceptionDateRefs = useRef<(HTMLInputElement | null)[]>([]);
  const addExceptionRef = useRef<HTMLButtonElement | null>(null);
  const pendingExceptionFocus = useRef<number | "add" | undefined>(undefined);
  const update = (changes: Partial<SiteFormValue>) =>
    onChange({ ...value, ...changes });
  const updateHour = (
    dayOfWeek: number,
    changes: Partial<SiteOperatingHourInput>,
  ) =>
    update({
      operating_hours: value.operating_hours.map((hour) =>
        hour.day_of_week === dayOfWeek ? { ...hour, ...changes } : hour,
      ),
    });

  useEffect(() => {
    const target = pendingExceptionFocus.current;
    if (target === undefined) return;
    pendingExceptionFocus.current = undefined;
    if (target === "add") addExceptionRef.current?.focus();
    else exceptionDateRefs.current[target]?.focus();
  }, [value.hour_exceptions.length]);

  function addException() {
    pendingExceptionFocus.current = value.hour_exceptions.length;
    update({
      hour_exceptions: [
        ...value.hour_exceptions,
        {
          date: "",
          closed: true,
          open_time: null,
          close_time: null,
          reason: null,
        },
      ],
    });
  }

  function removeException(index: number) {
    pendingExceptionFocus.current =
      value.hour_exceptions.length === 1
        ? "add"
        : Math.min(index, value.hour_exceptions.length - 2);
    update({
      hour_exceptions: value.hour_exceptions.filter(
        (_, currentIndex) => currentIndex !== index,
      ),
    });
  }
  const updateException = (
    index: number,
    changes: Partial<SiteHourExceptionInput>,
  ) =>
    update({
      hour_exceptions: value.hour_exceptions.map((exception, currentIndex) =>
        currentIndex === index ? { ...exception, ...changes } : exception,
      ),
    });

  return (
    <Stack spacing={3}>
      <section aria-labelledby="site-identity-heading">
        <Typography
          id="site-identity-heading"
          component="h3"
          variant="h6"
          sx={{ mb: 1 }}
        >
          Site identity
        </Typography>
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ flexWrap: "wrap" }}
        >
          <TextField
            label="Facility name"
            value={value.name}
            onChange={(event) => update({ name: event.target.value })}
            disabled={disabled}
            error={Boolean(errors.name)}
            helperText={errors.name}
            required
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="Site code"
            value={value.code}
            onChange={(event) => update({ code: event.target.value })}
            disabled={disabled}
            error={Boolean(errors.code)}
            helperText={errors.code || "Stable internal code, such as MAIN."}
            required
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 80 } }}
          />
          <FormControl
            fullWidth
            disabled={disabled}
            error={Boolean(errors.status)}
            sx={fieldSx}
          >
            <InputLabel id={statusLabelId}>Status</InputLabel>
            <Select
              labelId={statusLabelId}
              label="Status"
              value={value.status}
              onChange={(event) =>
                update({
                  status: event.target.value as SiteFormValue["status"],
                })
              }
            >
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="temporarily_closed">Temporarily closed</MenuItem>
              <MenuItem value="retired">Retired</MenuItem>
            </Select>
            {errors.status && <FormHelperText>{errors.status}</FormHelperText>}
          </FormControl>
          <TextField
            label="Timezone"
            value={value.timezone_override ?? ""}
            onChange={(event) =>
              update({ timezone_override: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.timezone_override)}
            helperText={errors.timezone_override}
            placeholder="America/Chicago"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 80 } }}
          />
        </Stack>
      </section>

      <section aria-labelledby="site-address-heading">
        <Typography
          id="site-address-heading"
          component="h3"
          variant="h6"
          sx={{ mb: 1 }}
        >
          Address and contact
        </Typography>
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ flexWrap: "wrap" }}
        >
          <TextField
            label="Address line 1"
            value={value.address_line1 ?? ""}
            onChange={(event) =>
              update({ address_line1: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.address_line1)}
            helperText={errors.address_line1}
            autoComplete="address-line1"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="Address line 2"
            value={value.address_line2 ?? ""}
            onChange={(event) =>
              update({ address_line2: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.address_line2)}
            helperText={errors.address_line2}
            autoComplete="address-line2"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="City"
            value={value.city ?? ""}
            onChange={(event) =>
              update({ city: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.city)}
            helperText={errors.city}
            autoComplete="address-level2"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="State"
            value={value.state ?? ""}
            onChange={(event) =>
              update({ state: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.state)}
            helperText={errors.state}
            autoComplete="address-level1"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="Postal code"
            value={value.postal_code ?? ""}
            onChange={(event) =>
              update({ postal_code: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.postal_code)}
            helperText={errors.postal_code}
            autoComplete="postal-code"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 30 } }}
          />
          <TextField
            label="Country"
            value={value.country ?? "US"}
            onChange={(event) =>
              update({
                country: nullableText(event.target.value.toUpperCase()),
              })
            }
            disabled={disabled}
            error={Boolean(errors.country)}
            helperText={errors.country}
            autoComplete="country"
            required
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 2 } }}
          />
          <TextField
            label="Main phone"
            value={value.phone ?? ""}
            onChange={(event) =>
              update({ phone: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.phone)}
            helperText={errors.phone}
            autoComplete="tel"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 40 } }}
          />
          <TextField
            label="Point of contact"
            value={value.contact_name ?? ""}
            onChange={(event) =>
              update({ contact_name: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.contact_name)}
            helperText={errors.contact_name}
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <TextField
            label="Contact email"
            type="email"
            value={value.contact_email ?? ""}
            onChange={(event) =>
              update({ contact_email: nullableText(event.target.value) })
            }
            disabled={disabled}
            error={Boolean(errors.contact_email)}
            helperText={errors.contact_email}
            autoComplete="email"
            fullWidth
            sx={fieldSx}
            slotProps={{ htmlInput: { maxLength: 320 } }}
          />
        </Stack>
      </section>

      <Box
        component="fieldset"
        sx={{ border: 0, m: 0, minInlineSize: 0, p: 0 }}
      >
        <Typography component="legend" variant="h6" sx={{ mb: 1 }}>
          Regular operating hours
        </Typography>
        {errors.operating_hours && (
          <FormHelperText error sx={{ mb: 1 }}>
            {errors.operating_hours}
          </FormHelperText>
        )}
        <Stack spacing={1}>
          {SITE_DAYS.map(([dayOfWeek, dayLabel]) => {
            const hour = value.operating_hours.find(
              (item) => item.day_of_week === dayOfWeek,
            ) ?? {
              day_of_week: dayOfWeek,
              closed: true,
              open_time: null,
              close_time: null,
            };
            const error = errors[`operating_hours.${dayOfWeek}`];
            const errorId = `${fieldGroupId}-hours-${dayOfWeek}-error`;
            return (
              <Box
                key={dayOfWeek}
                sx={{ borderTop: 1, borderColor: "divider", pt: 1 }}
              >
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { sm: "center" }, flexWrap: "wrap" }}
                >
                  <Typography sx={{ flex: "0 0 110px", fontWeight: 600 }}>
                    {dayLabel}
                  </Typography>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={hour.closed}
                        onChange={(event) =>
                          updateHour(dayOfWeek, {
                            closed: event.target.checked,
                            open_time: event.target.checked
                              ? null
                              : (hour.open_time ?? "08:00"),
                            close_time: event.target.checked
                              ? null
                              : (hour.close_time ?? "17:00"),
                          })
                        }
                        disabled={disabled}
                        slotProps={{
                          input: {
                            "aria-label": `${dayLabel} closed`,
                            "aria-describedby": error ? errorId : undefined,
                          },
                        }}
                      />
                    }
                    label="Closed"
                  />
                  <TextField
                    label={`${dayLabel} opens`}
                    type="time"
                    size="small"
                    value={hour.open_time ?? ""}
                    onChange={(event) =>
                      updateHour(dayOfWeek, { open_time: event.target.value })
                    }
                    disabled={disabled || hour.closed}
                    error={Boolean(error)}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ minWidth: 150 }}
                  />
                  <TextField
                    label={`${dayLabel} closes`}
                    type="time"
                    size="small"
                    value={hour.close_time ?? ""}
                    onChange={(event) =>
                      updateHour(dayOfWeek, { close_time: event.target.value })
                    }
                    disabled={disabled || hour.closed}
                    error={Boolean(error)}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ minWidth: 150 }}
                  />
                </Stack>
                {error && (
                  <FormHelperText id={errorId} error>
                    {error}
                  </FormHelperText>
                )}
              </Box>
            );
          })}
        </Stack>
      </Box>

      <section aria-labelledby="site-exceptions-heading">
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
        >
          <Typography id="site-exceptions-heading" component="h3" variant="h6">
            Hours exceptions
          </Typography>
          <Button
            type="button"
            size="small"
            startIcon={<AddOutlinedIcon />}
            disabled={disabled}
            ref={addExceptionRef}
            onClick={addException}
          >
            Add exception
          </Button>
        </Stack>
        <Stack spacing={1}>
          {value.hour_exceptions.map((exception, index) => {
            const error = errors[`hour_exceptions.${index}`];
            const errorId = `${fieldGroupId}-exception-${index}-error`;
            return (
              <Box
                key={`${exception.date}-${index}`}
                sx={{ borderTop: 1, borderColor: "divider", pt: 1 }}
              >
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={1.5}
                  sx={{ alignItems: { md: "center" }, flexWrap: "wrap" }}
                >
                  <TextField
                    label={`Exception ${index + 1} date`}
                    type="date"
                    size="small"
                    value={exception.date}
                    onChange={(event) =>
                      updateException(index, { date: event.target.value })
                    }
                    disabled={disabled}
                    error={Boolean(error)}
                    inputRef={(element) => {
                      exceptionDateRefs.current[index] = element;
                    }}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ minWidth: 160 }}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={exception.closed}
                        onChange={(event) =>
                          updateException(index, {
                            closed: event.target.checked,
                            open_time: event.target.checked
                              ? null
                              : (exception.open_time ?? "08:00"),
                            close_time: event.target.checked
                              ? null
                              : (exception.close_time ?? "17:00"),
                          })
                        }
                        disabled={disabled}
                        slotProps={{
                          input: {
                            "aria-label": `Exception ${index + 1} closed`,
                            "aria-describedby": error ? errorId : undefined,
                          },
                        }}
                      />
                    }
                    label="Closed"
                  />
                  <TextField
                    label={`Exception ${index + 1} opens`}
                    type="time"
                    size="small"
                    value={exception.open_time ?? ""}
                    onChange={(event) =>
                      updateException(index, { open_time: event.target.value })
                    }
                    disabled={disabled || exception.closed}
                    error={Boolean(error)}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ minWidth: 150 }}
                  />
                  <TextField
                    label={`Exception ${index + 1} closes`}
                    type="time"
                    size="small"
                    value={exception.close_time ?? ""}
                    onChange={(event) =>
                      updateException(index, { close_time: event.target.value })
                    }
                    disabled={disabled || exception.closed}
                    error={Boolean(error)}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: {
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ minWidth: 150 }}
                  />
                  <TextField
                    label={`Exception ${index + 1} reason`}
                    size="small"
                    value={exception.reason ?? ""}
                    onChange={(event) =>
                      updateException(index, {
                        reason: nullableText(event.target.value),
                      })
                    }
                    disabled={disabled}
                    error={Boolean(error)}
                    slotProps={{
                      htmlInput: {
                        maxLength: 200,
                        "aria-describedby": error ? errorId : undefined,
                      },
                    }}
                    sx={{ flex: "1 1 220px" }}
                  />
                  <Button
                    type="button"
                    color="inherit"
                    startIcon={<DeleteOutlineIcon />}
                    disabled={disabled}
                    onClick={() => removeException(index)}
                  >
                    Remove exception
                  </Button>
                </Stack>
                {error && (
                  <FormHelperText id={errorId} error>
                    {error}
                  </FormHelperText>
                )}
              </Box>
            );
          })}
        </Stack>
      </section>
    </Stack>
  );
}
