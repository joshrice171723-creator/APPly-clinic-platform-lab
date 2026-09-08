# Developer documentation

These documents explain how to work on meta_clinic. They describe current source mechanics; the repository root and nested `AGENTS.md` files describe agent policy, local task coordination own task scope/acceptance and coordination/status, and `meta_clinic_vault/` records product context, decisions, risks and dated evidence.

- [Getting started](getting-started.md): local prerequisites and the managed development lifecycle.
- [Contributing](contributing.md): branches, focused changes, checks and review.
- [CI](ci.md): GitHub checks and the boundary between CI, staging and production.
- [Architecture](../architecture/README.md): repository ownership, domain boundaries and implementation contracts.
- [Stripe monthly memberships](stripe-memberships.md): sandbox Connect credentials, local webhook delivery, membership lifecycle and manual acceptance gate.
- [Clinic background work](clinic-background-work.md): bounded PostgreSQL outbox recovery process, safety gates and deployment requirements.

Application-specific commands remain authoritative in [the API README](../../apps/api/README.md) and [the web README](../../apps/web/README.md). Hosted procedures remain authoritative in [EC2 operations](../../ops/aws/ec2/README.md), [environment notes](../../ops/aws/ec2/environments.md) and [the PostgreSQL cutover runbook](../../ops/aws/ec2/postgres-cutover.md).
