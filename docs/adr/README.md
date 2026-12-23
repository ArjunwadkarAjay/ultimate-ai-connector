# Architecture Decision Records

Each record explains one decision: the context, what was decided, and what follows from it. Records 0002–0016 were reconstructed from the project's commits so far and the code they introduced; the **Commit** column says where each decision first appears.

| ADR | Decision | Status | Date | Commit |
|---|---|---|---|---|
| [0001](./0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | 2026-12-02 | — |
| [0002](./0002-single-monorepo-separately-published-packages.md) | One pnpm monorepo, packages published separately | Accepted | 2026-12-02 | e395592 |
| [0003](./0003-platform-neutral-core-with-platform-packages.md) | Platform-neutral core with browser and Node packages | Accepted | 2026-12-02 | e395592 |
| [0004](./0004-pinned-curated-model-catalog.md) | A pinned, curated model catalog instead of live search | Accepted | 2026-12-02 | e395592 |
| [0005](./0005-device-tier-smart-router.md) | Route by device tier, with separate browser and Node rules | Accepted | 2026-12-02 | e395592 |
| [0006](./0006-one-engine-lazy-task-models.md) | One engine for every task, each with its own lazily loaded model | Accepted | 2026-12-02 | e395592 |
| [0007](./0007-bring-your-own-key-direct-calls.md) | Bring your own key: call providers directly, never store keys | Accepted | 2026-12-02 | e395592 |
| [0008](./0008-agent-client-protocol-for-local-agents.md) | Use the Agent Client Protocol for the user's local agents | Accepted | 2026-12-02 | e395592 |
| [0009](./0009-localhost-bridge-security-model.md) | A localhost bridge with origin allowlist, pairing code and sandbox folder | Accepted | 2026-12-02 | e395592 |
| [0010](./0010-site-only-model-storage-by-default.md) | Keep downloaded models private to the site by default | Accepted | 2026-12-02 | e395592 |
| [0011](./0011-ordered-backend-fallback-chain.md) | An ordered fallback chain across backends | Accepted | 2026-12-02 | e395592 |
| [0012](./0012-device-matrix-driven-tests.md) | Drive every test layer from one device matrix | Accepted | 2026-12-02 | e395592 |
| [0013](./0013-changesets-release-static-site.md) | Release with Changesets; host docs and examples as a static site | Accepted | 2026-12-02 | e395592 |
| [0014](./0014-rename-and-bridge-client-sdk.md) | Rename to ultimate-ai-connector and add a standalone bridge SDK | Accepted | 2026-12-02 | 9f6eb7b |
| [0015](./0015-apache-2-license.md) | License under Apache-2.0 | Accepted | 2026-12-08 | d4d2f34, 59342e7 |
| [0016](./0016-harden-acp-and-byok-connections.md) | Harden ACP and bring-your-own-key connections | Accepted | 2026-12-09 | fb5ff52, d3a8bb5 (PR #7) |
| [0017](./0017-sign-in-with-the-users-account.md) | Sign in with the user's AI account | Proposed | 2026-12-10 | 8bb8ae3, 5dbdafc, fb20598 |
| [0018](./0018-runtime-sources-consent-and-react.md) | Switch source at runtime, ask before downloads, several accounts, React components | Proposed | 2026-12-14 | this branch |
| [0019](./0019-cloud-options-usage-and-context.md) | Cloud options, usage and context | Proposed | 2026-12-15 | this branch |
| [0020](./0020-install-builds-from-git-branches.md) | Install builds from git branches | Proposed | 2026-12-23 | this branch |

## Adding a record

Copy the newest record, give it the next number, set **Status** to `Proposed` until the pull request merges, and add it to this table. Never edit an accepted decision in place: write a new record and mark the old one `Superseded by ADR-NNNN`.
