# meta_clinic frontend

React/TypeScript with Vite and npm. Owns screens, navigation, forms, accessibility and styles. Rails in [../api](../api/README.md) owns sessions, permissions, domain rules, records and integrations.

## Ownership

- `src/features/launch`: selling site, Contact, paperwork, training and inbox.
- `src/features/identity`: login UI only; no authentication authority.
- `src/features/clinic`: clinic shell, overview, synthetic patients and staff.
- `src/features/inventory`: office stock, pharmacy catalog, receipts and histories.
- `src/api`: same-origin HTTP client and response types.
- `src/shared`: neutral controls and loading/error handling.
- `public`: preserved brand, shared, launch and clinic styles.

No backend imports, database SDK, persistent browser record/token storage, service worker or raw-HTML injection. Capability flags hide unavailable controls; server checks remain mandatory. Quantities are strings; do not recalculate availability or infer clinical conversions here. Failed mutations are never automatically replayed. Retry keys survive uncertain form submissions until acknowledged or the page is left.

## Commands

Use Node 24 (`.node-version`) and the committed npm lockfile.

```sh
npm ci --ignore-scripts
npm run dev
npm test
npm run test:properties
npm run build
npm audit --audit-level=high
```

### Property tests (meta-clinic)

`fast-check` is a development-only dependency used with Vitest. Run
`npm run test:properties` for the focused suite, or `npm test` to include it
with all frontend tests. Tests live under `test/properties/`.

The resource property generates 500 sequences of navigation and out-of-order
request completions. It verifies the existing resource-result cancellation
guard against an independent request-ownership model. This is an in-memory
unit test: it does not start services, access databases, or establish complete
browser/account/tenant isolation.

Failures include a seed, shrink path, and minimized counterexample. To replay
the reported failure in PowerShell, set `FC_SEED` and `FC_PATH` to the reported
values, then run the focused test:

```powershell
$env:FC_SEED = '12345' # Replace with the reported seed.
$env:FC_PATH = '0:1' # Replace with the reported path.
npm run test:properties -- resource-results.test.ts
Remove-Item Env:FC_SEED, Env:FC_PATH
```

Keep the dependency version and test unchanged while replaying. Omit the
variables during normal resource-test runs so fast-check explores new cases. Add properties
for observable invariants; do not copy the implementation into the oracle.
See the [fast-check documentation](https://fast-check.dev/docs/introduction/).

The expanded trial adds 7,000 generated domain cases and 750 mocked API
scenarios per run, plus a deliberate precision-defect detection control.
These new tests use fixed seed `20260908` for a repeatable demonstration;
their seed is set in the test files (the environment variables above apply
only to the resource test). Change that seed to explore additional cases.

`npm run test:properties:explore` separately runs two explicit robustness
hypotheses. It currently exits nonzero: accepted dot-segment redirect paths
can normalize outside `/clinic`, and impossible February dates roll into
March. These are helper-level findings, not proven authorization bypasses or
end-to-end failures. No production code was changed to fix them. See
[the trial report](../../FAST-CHECK-TRIAL.md) for evidence and limitations.

Dev defaults to 127.0.0.1:3000 and proxies `/api` to 127.0.0.1:3001, preserving Host/Origin. `META_CLINIC_WEB_PORT` and `META_CLINIC_API_PORT` support isolated checkouts. Repository-root `bin/dev` is the canonical combined lifecycle; package-level `npm run dev` remains a frontend-only component command. `bin/verify-web` runs synthetic native-HTTP integration with its own database and processes.

The build outputs only static assets. Docker builds independently and serves them as an unprivileged nginx user on 8080, with strict same-origin CSP and no application secrets. The trusted edge in `ops/aws/ec2/nginx.conf` sends API requests directly to Rails. No cross-origin credential configuration is necessary.

The static image can serve the record-free clinic shell, but the default private/production host edge returns `/clinic` 404. The separately generated authenticated staging-review server may proxy that shell; Rails then permits clinic JSON only for the exact managed `StagingDemoUser` assignment. Protected page shells contain no records and data requests require a live authorized session. Browser history restoration reloads and reauthorizes; logout/account changes discard protected component state. Browser interaction/visual/accessibility acceptance remains separate from unit, build and HTTP checks.

Do not deploy from `site/`, include the vault in a build, or enter real/real-derived patient information. See [developer documentation](../../docs/development/README.md) and [Software Architecture](../../meta_clinic_vault/03%20Execution/Software%20Architecture.md).
