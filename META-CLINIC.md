# meta_clinic

## Current isolation state — 2026-09-08

This is the independent modular clinic product. The original application and
its Codex tasks are out of scope. Root and every nested `AGENTS.md` explicitly
bind work to `C:\Users\joshr\Desktop\meta-clinic`, including tasks in the
Codex **meta clinic** section. The actual checkout must still be verified.

- Upstream remote removed. The only remote is the previously authorized
  personal origin; no commits or pushes were made during this separation.
- GitHub workflow files, Sites hosting binding and AWS target file have been
  renamed with `.disabled`. Hosted script entrypoints and provider listeners
  fail closed. No external account was changed or service deployed.
- API boot rejects database URLs, non-project database names, foreign host,
  port or owner, and production startup. Inherited provider/encryption keys
  are removed from the API process environment only. Real Net::HTTP
  connections are blocked; provider integrations remain disconnected.
- PostgreSQL: `127.0.0.1:54339`, owner `meta_clinic_owner`, container and volume
  `meta_clinic-postgres-development`, both labeled `meta_clinic.owner=meta_clinic`.
  Fresh `meta_clinic_development` and `meta_clinic_test` databases were created,
  migrated independently and verified with the project-only schema. No source
  database was read or copied.
- The credential is generated locally in ignored `apps/api/tmp/postgres-password`;
  it is never printed. Existing storage without its matching credential fails
  closed instead of silently generating a replacement.
- Frontend/API defaults are `3100`/`3101`. The frontend proxy rejects other
  configured ports. The isolated local stack has been started and passed its
  database, process-ownership and HTTP readiness checks.
- Local synthetic role accounts and one local clinic workspace were created in
  `meta_clinic_development`. Its versioned operating profile was switched from
  primary care to therapy through the browser to verify the complete guarded
  UI/API/database path; no external provider was contacted.

Copied historical narratives below and in the vault/records are not current
meta_clinic deployment, ownership, business or acceptance evidence. Naming was
mechanically adapted at the user's request; original text remains in Git
history. Ordinary programming verbs, third-party APIs, historical provenance
links and exact Git allowlist slugs are deliberate naming exceptions.

### Verification of this separation

- Root and all 9 nested `AGENTS.md` files carry the explicit project boundary.
- Harness: 30 documents, 7 skills, 9 commands passed. Vault: 44 notes and
  521 wiki links passed. Vault hygiene emitted inherited size/lifecycle advisories.
- Local lifecycle: 16 tests / 76 assertions passed. Isolation: 3 tests / 10
  assertions passed, including foreign database settings and blocked HTTP.
- Syntax: 59 changed Ruby files passed. Schema migration IDs were reconciled
  against the imported source after correcting an unintended numeric rewrite.
- Frontend broad run: 228/230 passed; two tests caught an ordinary callback
  parameter incorrectly renamed as branding. Corrected it and reran all three
  affected files: 8 tests passed. TypeScript and production build passed.
  Existing React `patientLabel` DOM-prop warnings remain.
- Hosted setup `--apply` and the provider-listener command returned nonzero
  with the explicit disconnected message, without external operations.
- The inherited cloud suite is **not passing**: 27 tests, 23 errors and one
  failure. Most expect the deliberately archived target/workflow files; Windows
  also lacks Unix `grp` and POSIX permission behavior. No bindings were restored
  to satisfy retired deployment assumptions. This is not release verification.
- Development and test databases each report the distinct project name and
  owner `meta_clinic_owner`. Container label, persistent volume and loopback
  port mapping were checked. The schema is migrated; development contains only
  the explicitly created local synthetic workspace and role accounts.
- Original branded PNG cards are retained under `records/assets/`, outside
  served public folders; visible SVG initials now use M. Git history and
  third-party dependency contents were not rewritten. No credentials were copied.

**Limits:** one local profile-switch browser journey and bounded Rails/domain
checks were performed. No external provider, hosted environment, production
data, release operation or release acceptance was performed.
The process guards are not an OS firewall: generic sockets, arbitrary shell
commands and account-wide Codex/CLI integrations remain host capabilities.
A separate OS account/container with no shared credentials is still required
for adversarial system-wide isolation. Do not claim this checkout can enforce
that against unrestricted tools. All edits remain local and uncommitted.

Independent clinic-platform exploration, owned by `joshrice171723-creator`.

| Setting | Value |
| --- | --- |
| Private repository | https://github.com/joshrice171723-creator/APPly-clinic-platform-lab |
| Desktop checkout | `C:\Users\joshr\Desktop\meta-clinic` |
| Integration branch | `main` |
| Only push destination | `git@github.com:joshrice171723-creator/APPly-clinic-platform-lab.git` |
| Read-only upstream | `https://github.com/Fibrodysplasia/APPly.git` |
| Imported upstream main | `88af72e0567056707cc71a8ad37b752054d343e4` |

This is an independent repository, not a GitHub fork or linked Git worktree.
The import preserves published upstream main history. Uncommitted source-checkout
work, ignored environment files, databases, dependencies, and credentials were
not copied. Start experiment branches from this repository's main using a
`codex/` prefix and integrate them here.

## Write isolation

- GitHub's write deploy key is scoped to this repository only. The private key
  stays outside the checkout in the local SSH directory.
- The local SSH wrapper accepts only this repository's Git upload/receive
  commands and uses that one key with account SSH configuration and agent
  identities disabled. Unknown SSH hosts/commands are rejected before contact.
- `origin` is the only remote and default push destination. `upstream` was removed.
- HTTPS and other Git transports are disabled locally; SSH is the sole enabled
  transport. Git credential helpers are cleared for this checkout.
- A pre-push hook allowlists the exact origin URL and rejects additional origin
  push URLs. Guard scripts are installed under `.git/meta-clinic-hooks`, outside
  tracked files, so an upstream merge cannot silently replace the active guards.
  Reviewed script sources live under `meta-clinic-tools/`.
- GitHub Actions are disabled in repository settings. Existing workflow files
  are inherited reference material; no hosted testing or deployment is enabled.
- meta_clinic's project MCP connections are removed. Its current Codex task, hosted operations,
  and provider workflows are not authorized for this independent repository.

These controls restrict this checkout's configured Git operations. Local Git
configuration/hooks are editable; they are not an OS sandbox. The existing
account-wide GitHub CLI/MCP login still has upstream write permission. A user or
unrestricted process could bypass the local controls and use that login directly.
Do not claim system-wide prevention. To enforce that stronger boundary, run this
project in a separate OS account or container without inherited CLI/MCP tokens,
SSH agent, host credential mounts, or other account-wide credentials; give it
only this destination key and a separate read-only upstream credential.

Fresh clones do not inherit `.git/config`, hooks, or private keys. Do not push
from a new clone until equivalent destination-scoped credentials, transport
restrictions, and reviewed hooks are installed and checked.

## Historical upstream-update design — currently disconnected

The initial import used an authenticated read of upstream main. Routine upstream
fetches are currently blocked because no separately scoped read-only credential
has been configured. This is deliberate: do not enable the shared account login
as a shortcut. The missing credential must have Contents: read-only for
`Fibrodysplasia/APPly` and any required owner approval. Never paste it into chat,
tracked files, shell command arguments, or logs.

Only after a new explicit request to reconnect and an isolated read-only fetch path is configured and verified:

1. Fetch upstream main without changing this repository's default push target.
2. Create `codex/upstream-sync-YYYY-MM-DD` from this repository's current main.
3. Merge `upstream/main` there. Preserve this boundary, integration isolation,
   guard setup, and local runtime separation while resolving conflicts.
4. Run checks for changed areas, review the result, and merge it into personal
   main. Push only to origin. Never open a pull request against upstream.

## Historical initial runtime note — superseded by current state above

No application or database has been started. Inherited defaults still refer to
meta_clinic resources. Before running `bin/dev`, Rails, database tests, seed commands,
or Docker helpers, provision/verify a separate PostgreSQL container and volume,
loopback port, development/test databases, frontend/API ports, and local-only
provider settings. Check inherited process environment as well as files.
Do not use inherited deployment scripts or connect the lab to meta_clinic services.

## Free QA recommendation

The imported frontend already uses Vitest and TypeScript. Keep those fast checks
and the Rails tests; add browser coverage where it catches actual workflow bugs.
Fast-check is installed as a frontend development dependency. Run
`npm run test:properties` from `apps/web` for 500 generated in-memory
resource-cancellation sequences. See [the frontend README](apps/web/README.md)
for replay instructions and coverage limits. Other proposed QA tools below
remain uninstalled.

| Tool | Useful coverage | Cost boundary |
| --- | --- | --- |
| [Playwright](https://github.com/microsoft/playwright) | Real browser journeys, traces, screenshots, cross-browser tests | Open source; local execution needs no paid service |
| [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots) | Layout regressions across clinic configurations and viewport sizes | Included in Playwright; review baseline changes |
| [axe-core](https://github.com/dequelabs/axe-core) with [Playwright integration](https://playwright.dev/docs/accessibility-testing) | Detectable accessibility problems such as missing labels and contrast | Open source; automated coverage is incomplete |
| [Chrome Lighthouse](https://developer.chrome.com/docs/lighthouse/overview) | Performance and web-quality audits | Open source and available in DevTools; keep reports local |

Recommended first browser suite: login, select a clinic configuration, verify
available navigation/capabilities, complete one synthetic encounter, and confirm
tenant/role boundaries. Use a small smoke suite during edits and the broader
matrix at integration points. Do not replace semantic checks with screenshots.

[Playwright test agents](https://playwright.dev/docs/test-agents) provide planner,
generator, and healer workflows. The tooling is open source, but an AI model
service may cost money; it is not a guaranteed zero-cost AI QA service. Ordinary
Playwright tests can run locally without AI model calls. Review generated tests
and repairs so a healer cannot hide a product defect by weakening assertions.

[GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
has limited included usage for private repositories, so it is not the default
for a strict no-spending setup. Actions stay disabled here; use local tests.
