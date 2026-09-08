import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { formBody } from "../../src/api/client";
import { normalizeAppearance } from "../../src/features/clinic/appearancePreferences";
import {
  normalizeClinicPath,
  clinicRoute,
} from "../../src/features/clinic/clinicNavigation";
import { subscriptionMoney } from "../../src/features/clinic/subscriptions/contracts";
import { businessNow, setBusinessDate } from "../../src/shared/businessDate";

const settings = { numRuns: 1000, seed: 20260908 };
const cents = fc.bigInt({ min: -(10n ** 24n), max: 10n ** 24n });
function decimal(value: bigint) {
  const magnitude = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, "0")}`;
}
const moneyProperty = (format: typeof subscriptionMoney) =>
  fc.property(cents, (value) => {
    const amount = decimal(value);
    expect(format(amount, "USD").replaceAll(",", "")).toBe(`USD ${amount}`);
  });

it("preserves exact decimal amounts beyond floating-point precision", () => {
  fc.assert(moneyProperty(subscriptionMoney), settings);
});

it("detects a deliberately injected floating-point precision defect", () => {
  const result = fc.check(
    moneyProperty((amount, currency) =>
      subscriptionMoney(Number(amount).toFixed(2), currency),
    ),
    settings,
  );
  expect(result.failed).toBe(true);
  console.info("DELIBERATE DEFECT", {
    seed: result.seed,
    path: result.counterexamplePath,
    shrinks: result.numShrinks,
    cents: result.counterexample?.map(String),
  });
});

it("normalizes arbitrary appearance data without mutation", () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      const before = JSON.stringify(value);
      const output = normalizeAppearance(value);
      expect(["juniper", "cobalt", "plum", "saffron"]).toContain(
        output.palette,
      );
      expect(["system", "light", "dark"]).toContain(output.mode);
      expect(normalizeAppearance(output)).toEqual(output);
      expect(JSON.stringify(value)).toBe(before);
    }),
    settings,
  );
});

it("path normalization is idempotent and removes trailing separators", () => {
  fc.assert(
    fc.property(fc.string(), (path) => {
      const normalized = normalizeClinicPath(path);
      expect(normalizeClinicPath(normalized)).toBe(normalized);
      expect(normalized === "/" || !normalized.endsWith("/")).toBe(true);
    }),
    settings,
  );
});

it("schedule aliases retain only positive safe patient identifiers", () => {
  fc.assert(
    fc.property(
      fc.oneof(fc.string(), fc.integer({ min: 1, max: 1000000 }).map(String)),
      (value) => {
        const output = clinicRoute(
          "/clinic/schedule",
          `?patient_id=${encodeURIComponent(value)}&unrelated=discard`,
        ).search;
        const valid =
          /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
        expect(output).toBe(valid ? `?patient_id=${value}` : "");
      },
    ),
    settings,
  );
});

it("form serialization preserves decimal strings and explicit consent", () => {
  fc.assert(
    fc.property(cents, fc.boolean(), (value, consent) => {
      const form = new FormData();
      form.set("terms[amount]", decimal(value));
      form.set("consent", consent ? "on" : "off");
      expect(formBody(form)).toEqual({
        terms: { amount: decimal(value) },
        consent,
      });
    }),
    settings,
  );
});

it("rejects reserved object keys at root and nested positions", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("__proto__", "constructor", "prototype"),
      fc.boolean(),
      fc.string(),
      (key, nested, value) => {
        const form = new FormData();
        form.set(nested ? `terms[${key}]` : key, value);
        expect(() => formBody(form)).toThrow("Unsupported field name");
      },
    ),
    settings,
  );
});

it("preserves valid civil dates including leap days", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 15, 12));
  try {
    fc.assert(
      fc.property(
        fc.integer({ min: 1900, max: 2100 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 31 }),
        (year, month, candidate) => {
          const day = Math.min(candidate, new Date(year, month, 0).getDate());
          setBusinessDate(
            `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
          );
          const result = businessNow();
          expect([
            result.getFullYear(),
            result.getMonth() + 1,
            result.getDate(),
          ]).toEqual([year, month, day]);
        },
      ),
      settings,
    );
  } finally {
    setBusinessDate("");
    vi.useRealTimers();
  }
});
