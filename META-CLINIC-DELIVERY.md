# meta_clinic delivery record

This is the local work and next-step record for the independent Desktop
`meta-clinic` project. It is not an external roadmap or release approval.

## Direction

Build one app with a shared foundation, optional modules, and clinic presets.
A preset is a starting setup, not a separate app or a permanent specialty wall.
Share patient identity, permissions, records, scheduling, and exact-value rules.
Keep specialty tools separate only where their data or workflow truly differs.

User clarification: clinic features are selected during implementation, before
the clinic begins using the app. Clinics do not later lose features. Build an
implementation-time setup and finalization flow, not module shutdown,
retirement, or feature-removal workflows.

Setup authority belongs only to Omni users working with the clinic. A clinic
administrator's role or `roles.manage` permission does not grant setup access.
The server must check existing Omni authority for draft changes, review, and
finalization. Clinic staff receive a read-only view of their completed setup.

The current Omni identity is guarded for local development/testing. This epic
does not create a production operator account or broaden that guard.

All providers stay disconnected. No original-app resources, external task
systems, commits, pushes, or deployments are part of this work.

## Delivery rules

- Complete a coherent epic before running its consolidated checks.
- Repair actual findings and rerun only affected checks.
- Use three bounded agent lanes while independent useful work is available.
- Use inexpensive agents for small discovery/documentation tasks.
- Review relevant industry workflows against primary sources before each epic
  and again after it; use the review to choose the next epic based on the
  largest remaining gap.
- Keep implemented behavior, passing checks, and unresolved approval separate.

## Epic 1 — implementation-time clinic setup

Status: setup core implemented; final backend/HTTP verification remains pending.

Source-inspected behavior: server-owned Omni setup authority, draft module selection,
explicit review and finalization, strict response ownership checks, and a
read-only finalized summary. Clinic-admin permission does not determine setup
access.

Outcome: move beyond fixed profile selection toward supported module choices
before clinic use. Save draft setup versions, review the choices, and finalize
the clinic for operation. Finalized setup is read-only; normal clinic users
cannot remove features.

Owners: backend agent owns API/platform logic; frontend agent owns setup UI
and response validation; verification agent prepares isolated check commands;
root integrates contracts and records the result.

Principal failure: operational work starts before setup is finalized, an
established clinic is accidentally reopened for editing, or an outdated
browser finalizes choices the administrator did not review.

Prevention: Omni-only server authorization; draft/finalized states;
server-owned module/dependency validation;
server-computed review; checks again under a clinic lock at finalization;
operational write gates while in draft. Existing configurations migrate to
finalized so established clinics never become editable by accident.

Proof at epic end: focused server/API checks for setup choices/dependencies,
draft operation denial, finalization, rejection of later changes, stale writes,
and retained setup history; frontend contract/interaction checks; build; one
isolated native setup-to-operation flow if supported safely.

Recovery: a rejected draft change leaves the prior draft intact. An uncertain
save requires reloading saved state before retrying. Never erase history or
silently reopen a finalized clinic to recover.

Setup-core evidence: frontend suite passed (29 files, 237 tests); TypeScript
repairs were followed by a passing build and 7 focused setup UI tests. The
initial broad backend run was interrupted by a managed database stop and is
not passing evidence; storage was preserved. A later focused run had 16 tests,
126 assertions, and one draft-write gate failure. The gate was repaired and
the affected API file passed with 3 tests, 36 assertions after test-session and
patient fixture corrections. Runtime login guards were not weakened.

Native HTTP verification failed during development fixture preparation; its
generated scratch database and child processes were cleaned up. The original
harness suppressed the diagnostic, so the cause is not yet established.
These results cover the setup core before the new console integration; they
do not prove the pending console. Broad backend/security/concurrency, browser,
and operational acceptance remain separate. The regenerated schema includes
preexisting changes and formatting churn, not a narrowly isolated diff.
Module configuration completion is not go-live approval.

Supported first-epic setup choices are inventory, reminders, staff messaging,
scribe, and workforce. Patient identity remains mandatory. Other modules stay
locked with an explanation while their shared route/permission dependencies
are made explicit; showing a switch is not proof that a module is separable.

Scope correction: shutdown planning was stopped before any implementation
edits. The delivery direction above supersedes that initial plan.

## Candidate next epics

### Epic 2: Omni implementation console

Backend owns Rails identity projection, implementation routes, provisioning
records, shared setup services, and the operational gate. Frontend owns the
standalone `/implementation` route and a reused configuration editor.

The console lists only targets explicitly created through it. Creation is
atomic and keyed to the operator/request: an identical retry returns the same
clinic; a changed request with the same key is rejected. It must not move
Omni's membership, assign clinic users, or expose patient records. Existing
clinic-scoped setup APIs retain their same-practice authority.

Principal failures: retry creates duplicate clinics; target switching saves
to the wrong clinic; a clinic admin gains global setup access; finalization
mistakenly enables ordinary operations. Prevent these with server-owned target
authority, request deduplication, expected target/version validation, and a
separate pending-readiness gate for console-created targets. No go-live action
or professional approval is included in this slice.

Proof: denied ordinary-user access, same-key retry and changed-payload conflict,
no membership reassignment, target-bound preview/save/finalize, and continued
operational denial after composition finalization. Test the user-facing
unknown-outcome recovery without automatic request replay. A rejected write
must preserve the previous target/configuration. No broad cleanup or reset is
a recovery step. Source implementation is present; integrated verification is
in progress. The consolidated frontend run finished with 239 passing tests
and one provider-flow test timing out at 5 seconds. Unsupported MUI component
properties in the new console were repaired. The affected tests passed
(22 tests: implementation contracts and provider flow) with two workers; the
full suite was not repeated. The agent's initial build-success report lacked
a terminal exit result and was retracted. The explicit build exited 1: one
unknown-to-number narrowing error in implementation response validation and
three appearance-test user fixtures missing the new authority flag. The
number type predicate and fixtures were corrected without weakening the
authority contract. The subsequent build completed with explicit exit 0
(session 18682; Vite built in 18.14 seconds). No behavior-changing repair or
additional full test run was needed for those type/fixture corrections.
The backend consolidated run finished with 14 tests, 742 assertions, one
failure and no errors. The architecture model inventory omitted the two new
implementation records; those entries were added and the affected architecture
file passed with 5 tests, 637 assertions, no failures or errors. The isolated
HTTP journey passed fixture preparation but failed its process-startup gate;
the generated scratch database and child processes were cleaned up. Its old
readiness loop allowed about 10 seconds when connections were refused. The
checker now allows a bounded 120 seconds and detects exited children early;
Ruby syntax passed. The instrumented run then cleared migrations, fixture
preparation and startup, proving startup could succeed with the bounded
deadline. It later ended on a 10-second request timeout during the default
local-role account contract, before reaching the Omni console checks; cleanup
again removed only its scratch database and child processes. The verifier's
per-request open/read bounds are now 5/30 seconds for the next consolidated
Epic 3 run. That failure is not console acceptance evidence.
These are not yet passing console acceptance evidence.

Next-slice source review: existing facility updates save the site before
replacing hours outside one encompassing transaction. Reusing that controller
would preserve a partial-save risk. Extract an atomic site writer with target
and actor authorization, stale-update protection and duplicate-safe creation.
Use explicit implementation target routes, never Omni membership reassignment.
Staff directory entries are not login accounts or access grants: account/access
provisioning needs its own subsequent implementation, not a misleading claim
that creating a staff row completes onboarding. No new target becomes
operational through either slice.

Epic 3 acceptance is defined around the meaningful failure boundaries:
authorized Omni cross-membership targeting, denial of clinic admins and raw
unprovisioned practice IDs, exact target validation in the UI, atomic invalid
schedule rollback, stale-write rejection, exact-key create replay, malformed
stored-hours warnings, unchanged memberships, finalized module composition,
editable operating details and continued pending readiness. Backend evidence
must prove authority, target scope, transactions and retry behavior; frontend
evidence must prove response ownership, recovery and warning states.

Choose the next one after Epic 2 console evidence and workflow review, not by starting
all specialties at once.

1. Shared versioned intake/forms with one primary-care and one behavioral-health
   use case. Preserve original answers and template versions.
2. Recurring scheduling for therapy, with one-visit versus whole-series changes,
   time-zone rules, conflict handling, and unchanged shared booking authority.
3. Multi-resource scheduling for infusion, only after reviewing real operational
   workflows. Reuse the inventory ledger instead of copying it.

Infrastructure prerequisite discovered during implementation: the current
account model has one practice per staff account. The new Omni console creates
and selects an empty draft clinic explicitly, dedupes creation retries, and
never moves accounts or reopens an established clinic. Finish its integrated
proof before another feature epic. Then address target-bound locations,
staff/access setup and realistic workflow rehearsal. Readiness evidence and
approval remain separate from configuration locking; setup endpoints alone
are not a complete implementation workflow.

Behavioral health should support therapy and psychiatry tools together or
separately. Medication management should be reusable by other specialties.
No prescribing, treatment protocol, live integration, or real-patient authority
comes from a clinic preset.

## Remaining acceptance gates

Local synthetic tests are not provider, security, clinical, privacy, legal,
accessibility, operational, or release approval. Those gates remain separate.
