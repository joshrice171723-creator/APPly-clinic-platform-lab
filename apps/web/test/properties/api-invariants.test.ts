import fc from "fast-check";
import { expect, it, vi } from "vitest";
import { api, clearCsrf, csrf } from "../../src/api/client";

const settings = { numRuns: 250, seed: 20260908 };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

it("parallel reads share one bootstrap before issuing requests", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (count) => {
      clearCsrf();
      let release!: (value: Response) => void;
      const pending = new Promise<Response>((resolve) => {
        release = resolve;
      });
      const fetcher = vi.fn((path: unknown) =>
        path === "/api/csrf" ? pending : Promise.resolve(json({ ok: true })),
      );
      vi.stubGlobal("fetch", fetcher);
      try {
        const requests = Array.from({ length: count }, (_, index) =>
          api(`/api/trial-${index}`),
        );
        expect(fetcher).toHaveBeenCalledTimes(1);
        release(json({ csrf_token: "synthetic-only" }));
        await Promise.all(requests);
        expect(fetcher).toHaveBeenCalledTimes(count + 1);
      } finally {
        clearCsrf();
        vi.unstubAllGlobals();
      }
    }),
    settings,
  );
});

it("session rotations reject stale bootstrap results", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (rotations) => {
      clearCsrf();
      let release!: (value: Response) => void;
      const pending = new Promise<Response>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(() => pending),
      );
      try {
        const request = csrf();
        const rejected = expect(request).rejects.toMatchObject({ status: 409 });
        for (let index = 0; index < rotations; index++) clearCsrf();
        release(json({ csrf_token: "stale-synthetic-only" }));
        await rejected;
      } finally {
        clearCsrf();
        vi.unstubAllGlobals();
      }
    }),
    settings,
  );
});

it("failed writes never automatically replay across HTTP and network failures", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 400, max: 599 }),
      fc.boolean(),
      fc.jsonValue(),
      async (status, networkFailure, body) => {
        clearCsrf();
        const fetcher = vi.fn((path: unknown) => {
          if (path === "/api/csrf")
            return Promise.resolve(json({ csrf_token: "synthetic-only" }));
          return networkFailure
            ? Promise.reject(new TypeError("Synthetic network failure"))
            : Promise.resolve(json({ error: "Synthetic rejection" }, status));
        });
        vi.stubGlobal("fetch", fetcher);
        try {
          await expect(
            api("/api/trial", { method: "POST", body }),
          ).rejects.toThrow();
          expect(fetcher).toHaveBeenCalledTimes(2);
          expect(
            fetcher.mock.calls.filter(([path]) => path === "/api/trial"),
          ).toHaveLength(1);
        } finally {
          clearCsrf();
          vi.unstubAllGlobals();
        }
      },
    ),
    settings,
  );
});
