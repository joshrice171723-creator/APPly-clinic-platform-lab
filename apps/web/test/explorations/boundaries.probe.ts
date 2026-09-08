import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { loginDestination } from "../../src/api/client";
import { businessNow, setBusinessDate } from "../../src/shared/businessDate";

// Exploratory hypotheses, not established product acceptance requirements.
// Kept in a separate command so discovered failures remain explicit.
it("hypothesis: accepted clinic destinations remain in clinic after URL normalization", () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 20 }), (depth) => {
      const destination = loginDestination(
        `/clinic/inventory/${"../".repeat(depth)}admin`,
      );
      const pathname = new URL(destination, "https://synthetic.invalid")
        .pathname;
      expect(
        destination === "/portal" ||
          pathname === "/clinic" ||
          pathname.startsWith("/clinic/"),
      ).toBe(true);
    }),
    { numRuns: 1000, seed: 20260908 },
  );
});

it("hypothesis: impossible February dates fall back instead of rolling into March", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 15, 12));
  try {
    fc.assert(
      fc.property(
        fc.integer({ min: 1900, max: 2100 }),
        fc.integer({ min: 30, max: 31 }),
        (year, day) => {
          setBusinessDate(`${year}-02-${day}`);
          expect(businessNow().getTime()).toBe(
            new Date(2026, 0, 15, 12).getTime(),
          );
        },
      ),
      { numRuns: 1000, seed: 20260908 },
    );
  } finally {
    setBusinessDate("");
    vi.useRealTimers();
  }
});
