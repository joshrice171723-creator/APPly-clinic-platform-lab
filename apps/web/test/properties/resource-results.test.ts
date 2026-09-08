import fc from "fast-check";
import { expect, it } from "vitest";
import { applyResourceResultIfActive } from "../../src/shared/ui";

const operation = fc.record({
  navigate: fc.boolean(),
  requestIndex: fc.nat({ max: 100 }),
  payload: fc.string(),
});

it("only publishes current request results across navigation and completion orders", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(operation, { minLength: 1, maxLength: 60 }),
      async (operations) => {
        const requests = [
          { controller: new AbortController(), settled: false },
        ];
        let current = 0;
        const published: string[] = [];
        const expected: string[] = [];

        const complete = async (index: number, payload: string) => {
          const request = requests[index];
          if (request.settled) return;
          request.settled = true;
          // The oracle uses request ownership, independently of abort state.
          if (index === current) expected.push(payload);
          await Promise.resolve(payload).then((value) =>
            applyResourceResultIfActive(request.controller.signal, value, (v) =>
              published.push(v),
            ),
          );
          expect(published).toEqual(expected);
        };

        for (const step of operations) {
          if (step.navigate) {
            requests[current].controller.abort();
            current = requests.length;
            requests.push({
              controller: new AbortController(),
              settled: false,
            });
          }
          await complete(step.requestIndex % requests.length, step.payload);
        }

        // Resolve remaining requests newest first: stale results must not
        // overwrite the newest page, and an active result must not be dropped.
        for (let index = requests.length - 1; index >= 0; index--) {
          await complete(index, `response-${index}`);
        }
        expect(published).toEqual(expected);
        expect(published.length).toBeGreaterThan(0);
      },
    ),
    {
      numRuns: 500,
      ...(process.env.FC_SEED !== undefined
        ? { seed: Number(process.env.FC_SEED) }
        : {}),
      ...(process.env.FC_PATH !== undefined
        ? { path: process.env.FC_PATH }
        : {}),
    },
  );
});
