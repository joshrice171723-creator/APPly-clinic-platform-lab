# Fast-check trial — 2026-09-08

## Scope and method

Independent meta-clinic checkout, base commit
`a989aadedad3e58c266b20fded539b66f4501ef7`. Local test/config/documentation
changes only; no application behavior changes, commits, pushes, external
coordination, databases, services, or browser sessions. API calls are mocked
with independently created synthetic responses. No Stage 1 findings were
used as test cases, and its active task was not modified.

Failure-first objective: show that generated inputs can check real helpers,
exercise session/request ordering, and reduce failures to reproducible cases.
The principal risk is false confidence from weak test oracles. Detection uses
explicit assertions and a deliberate in-memory precision defect passed to
the same property as the real formatter. This control must fail internally
for its test to pass. No deliberate defects are written to application code.

## Repeatable coverage

Run from `apps/web`: `npm run test:properties`.

| Area | Generated cases per run |
| --- | ---: |
| Request ownership across navigation/completion sequences | 500 |
| Exact decimal formatting, including beyond Number precision | 1,000 |
| Appearance normalization, idempotence, and input preservation | 1,000 |
| Path normalization | 1,000 |
| Schedule patient-ID filtering through public routing function | 1,000 |
| Form decimal preservation and consent | 1,000 |
| Reserved object-key rejection | 1,000 |
| Valid civil dates, including leap-date handling | 1,000 |
| Parallel reads sharing CSRF bootstrap | 250 |
| Session rotations rejecting stale bootstrap | 250 |
| HTTP/network write failures never automatically replaying | 250 |
| **Total, excluding defect control and exploratory probes** | **8,250** |

These are generated trials, not 8,250 distinct requirements or guaranteed
unique inputs. Sequence cases contain multiple operations. This tests the
resource-result helper, not the complete React hook. API tests use controlled
completion boundaries, not a general scheduler exploring every interleaving.

New tests use seed `20260908`; rerunning reproduces the demonstration. The
original resource test supports `FC_SEED`/`FC_PATH` as documented in the web
README. Mutation control reduced a precision failure to cents
`-265721840507715951` after 74 shrink steps. This is a deliberately injected
defect, not a newly discovered defect in the real formatter.

## Exploratory findings — deliberately left failing

Run `npm run test:properties:explore`. These two hypotheses run separately
from the regression suite; they are not skipped or marked as expected passes.
Observed command: two failures, 1.61 seconds total, 128 ms test execution.

1. **Redirect canonicalization:** the helper accepts
   `/clinic/inventory/../../admin`, which URL normalization turns into
   `/admin`. Seed `20260908`, shrink path `1:1:0:0`, minimized depth `2`.
   Failed after two generated trials and three shrink steps. This disproves
   the hypothesis that accepted clinic destinations always remain under
   `/clinic`; it does not establish server authorization bypass, cross-origin
   redirect, or an exploitable user journey.
2. **Impossible civil dates:** `1900-02-30` is accepted by the date helper
   and rolls to March 2 instead of rejecting/falling back. Seed `20260908`,
   shrink path `0:0:0`, minimized tuple `[1900,30]`. Failed after one trial
   and two shrink steps. This is a defensive-validation question; caller or
   server validation may prevent it in real workflows.

The probes deliberately target suspected edge-case families. Fast-check did
not autonomously discover the areas to inspect. It generated variations,
checked the stated hypotheses, and minimized the counterexamples.

Recovery/disproof path: inspect caller and backend validation before deciding
whether either requires a product change. Any approved fix should retain the
counterexample as a regression. No repairs were included in this trial.

## Interpretation and limits

Useful for repeatable logic/API boundary checks with thousands of local
executions after a one-time authoring cost. Test execution itself requires no
AI calls or model tokens; writing and interpreting these tests did use this
assistant. No token savings or Playwright speed ratio was measured.

Not a replacement for browser navigation, visual layout, accessibility,
authentication integration, backend authorization, or full Stage 1 assessment.
Draft-preview and chart-link expansion proposed earlier was not included;
the implemented scope is the table above. No clinical/security/release
acceptance is implied.

The first trial caught an incorrect private-function import in the new test;
it was corrected to exercise the public `clinicRoute` API. Application source
was unchanged. Final verification results are recorded below.

## Verification

- Full frontend regression: **28 files, 230 tests passed**, 240.83 seconds
  wall time. Existing React `patientLabel` DOM-prop warnings remain.
- Property files within that run: domain 3,147 ms, API 1,883 ms, resource
  983 ms; approximately **6.0 seconds summed test execution**, excluding
  startup/import overhead. This is not an isolated wall-time benchmark.
- Exploratory command: **two failures preserved**, as detailed above.
- Production build and TypeScript checking passed; Vite bundling took 18.23 seconds.
- Changed test/config/package files: Prettier passed. `git diff --check`
  passed; no application source diff.
- Dependency audit from the earlier installation: zero vulnerabilities;
  no additional dependencies were introduced in this expansion. The earlier
  repository-wide format check had inherited failures; those unrelated files
  were not reformatted. Audit and harness checks were not repeated here.
- Raw full-suite JSON: ignored local `tmp/fast-check-trial-results.json`.
- Browser, Rails, live auth/tenancy, and deployment checks were not run.
