# meta_clinic implementation guide

Status: the local Omni console and module-locking workflow are implemented in
source. Integrated verification is still in progress; this is not go-live
approval. See META-CLINIC-DELIVERY.md for actual check results.

## Confirmed operating model

Clinic setup is an implementation-time operation that happens before normal
clinic use. It is not a clinic feature-retirement workflow, a self-service
configuration screen, or a way for clinic staff to disable capabilities.

Only the synthetic Omni operator may perform assisted setup. The authority
check is the existing exact-account policy in
`apps/api/app/services/development/test_accounts.rb`: `omni@test.com`, with
the required local test/development guard. Ordinary clinic administrators and
their `roles.manage` permission must not be treated as platform setup
authority.

The intended lifecycle is:

1. Omni creates a new clinic target with its name and timezone, then reviews
   its profile and module choices.
2. The target remains draft/unfinalized while implementation details are
   reviewed.
3. Omni explicitly locks the module configuration.
4. The target remains pending while readiness evidence is reviewed separately.
5. Ordinary clinic work requires both a finalized configuration and the separate
   readiness decision. Configuration locking alone does not authorize use.

Draft targets must fail closed for operational writes. Finalization should be
an explicit, auditable, server-side transition; it must not silently occur as
an incidental side effect of production practice creation.

## Target and identity boundaries

The current `User` model has one `clinic_membership`, and existing clinic
routes resolve `current_practice` from that membership. A new setup target must
therefore not be reached by switching or reassigning Omni’s current clinic
membership. Setup needs an implementation-console route with an explicit
practice target ID, independent of `ClinicContext`.

The console should be global to the authorized Omni operator, target one
explicit clinic at a time, and re-check the operator, target, and lifecycle
state on every request. It must not grant clinic staff additional permissions
or expose a clinic picker that implies cross-tenant authority.

## Existing code and the gap

The platform registry and profile transition code already exist in:

- `apps/api/app/services/clinic/platform/capability_registry.rb`
- `apps/api/app/services/clinic/platform/bootstrap_practice.rb`
- `apps/api/app/services/clinic/platform/change_configuration.rb`
- `apps/api/app/controllers/clinic/platform_configuration_controller.rb`

`Clinic::Practice` invokes `BootstrapPractice` from an `after_create` callback
(`apps/api/app/models/clinic/practice.rb`). New practices now receive a draft
configuration by default; an already-finalized configuration is accepted only
for explicit local synthetic test/development construction. This preserves
operational fixture coverage without silently activating production clinics
and is not the required explicit pre-use console workflow.

The separate console now lives at `/implementation` and
`/implementation/practices/:id`. Its API controller is
`apps/api/app/controllers/implementation/practices_controller.rb`.
`Clinic::Implementation::ProvisionPractice` creates an empty draft target and
an immutable operator/request receipt in one transaction. Repeating the same
request key and payload returns that target; changing the payload with the
same key is rejected. It never moves Omni's membership or creates patients.
`Development::TestClinic` and `Development::BulkDevSeed` remain synthetic
fixture paths, not a production onboarding contract.

The console reuses the platform configuration services with explicit target
authority. New implementation targets remain blocked from ordinary operations
even after their module choices are locked. Currently the target only supports
pending readiness: there is no activation action or completed readiness process.

The next gap is practical assisted setup: target-bound locations, staff and
access, followed by workflow rehearsal and a separate readiness decision.
Implement these without moving Omni's membership, unlocking module choices,
or treating a checklist or automated test as clinical approval. Production
operator identity and release approval remain outside this local-only slice.

All examples and verification targets remain synthetic and local. This guide
does not authorize secrets, external providers, deployment, publishing, or
real/confidential data.
