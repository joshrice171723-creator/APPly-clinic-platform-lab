# Meta-clinic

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
- `origin` is the default push destination. `upstream` has an unusable push URL.
- HTTPS and other Git transports are disabled locally; SSH is the sole enabled
  transport. Git credential helpers are cleared for this checkout.
- A pre-push hook allowlists the exact origin URL and rejects additional origin
  push URLs. Guard scripts are installed under `.git/meta-clinic-hooks`, outside
  tracked files, so an upstream merge cannot silently replace the active guards.
  Reviewed script sources live under `meta-clinic-tools/`.
- GitHub Actions are disabled in repository settings. Existing workflow files
  are inherited reference material; no hosted testing or deployment is enabled.
- APPly's project MCP connections are removed. Its Shortcut, hosted operations,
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

## Upstream updates

The initial import used an authenticated read of upstream main. Routine upstream
fetches are currently blocked because no separately scoped read-only credential
has been configured. This is deliberate: do not enable the shared account login
as a shortcut. The missing credential must have Contents: read-only for
`Fibrodysplasia/APPly` and any required owner approval. Never paste it into chat,
tracked files, shell command arguments, or logs.

After an isolated read-only fetch path is configured and verified:

1. Fetch upstream main without changing this repository's default push target.
2. Create `codex/upstream-sync-YYYY-MM-DD` from this repository's current main.
3. Merge `upstream/main` there. Preserve this boundary, integration isolation,
   guard setup, and local runtime separation while resolving conflicts.
4. Run checks for changed areas, review the result, and merge it into personal
   main. Push only to origin. Never open a pull request against upstream.

## Runtime setup remains separate

No application or database has been started. Inherited defaults still refer to
APPly resources. Before running `bin/dev`, Rails, database tests, seed commands,
or Docker helpers, provision/verify a separate PostgreSQL container and volume,
loopback port, development/test databases, frontend/API ports, and local-only
provider settings. Check inherited process environment as well as files.
Do not use inherited deployment scripts or connect the lab to APPly services.

## Free QA recommendation

The imported frontend already uses Vitest and TypeScript. Keep those fast checks
and the Rails tests; add browser coverage where it catches actual workflow bugs.
No new QA packages were installed during repository setup.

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
