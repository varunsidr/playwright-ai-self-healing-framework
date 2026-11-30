# Staging-readiness implementation — 18 November 2026

P1's locally executable readiness tooling is implemented. No staging deployment exists, as confirmed by the user. Hosted acceptance, actual database binding, inbox delivery and cleanup verification remain blocked. Docker's Linux engine is still unavailable; the previous full-matrix launch failures remain unresolved.

## Changes

- Added a versioned JSON schema and an intentionally incomplete configuration template under `config/ecommerce-staging.*.json`. AJV 6.15.0 was already installed transitively; it is now a direct pinned dependency with a matching lockfile declaration. No dependency upgrade was performed.
- Added `npm run staging:ecommerce:readiness -- <config> <new-report-directory> [--probe]`. Offline inspection makes no network/model calls. Optional probes check non-production GitHub/Vercel identity and strict health JSON without following redirects or forwarding credentials to the website.
- Reports distinguish configured metadata, operator-attested service evidence and independently checked deployment/health observations. They retain source/evidence digests without storing credential values. They never claim hosted acceptance or grant write authorization.
- Required evidence summaries are bound to the reviewed website revision, database project, prerequisite and run namespace. Missing, edited, oversized or escaping files are rejected. Summaries do not replace independently executed service verification.
- Replaced the flag-only full-suite preflight with configuration-backed readiness and target/customer matching. CI runs it separately and gates browser execution on success. Probe credentials are excluded from the browser step, and the job has explicit read permissions.
- The fixture write guard now also requires a fresh, matching preflight report. Reports older than one hour, configuration edits, different origins and missing probe evidence keep browser writes blocked. Explicit operator confirmation remains necessary.
- Documented the full setup, evidence format, local report handoff and future CI configuration in `ecommerce-staging-readiness.md`.

## Verification

The complete `npm run check` gate passed, including **117 script regressions**, formatting, lint, typecheck, static analysis and the existing 304-check mapping validation. Fourteen regressions directly cover readiness, identity/target mismatch, evidence integrity, credential isolation, report freshness and CI gating.

A fresh real public-safe Chromium run passed **5/5 selected browser checks** with zero retries. This verifies that the updated fixture guard preserves the selected read-only journeys; it does not replace the full four-project matrix or hosted acceptance.

The real offline CLI invocation against the empty template returned exit code 1 and listed **19 explicit blockers**, as intended. No staging identities, attestations, provider observations or database results were invented. The positive deployment/health tests use deterministic supplied HTTP responses and are not live staging observations.

Evidence:

- `test-results/staging-readiness-check-2026-11-18.log`
- `test-results/staging-readiness-browser-2026-11-18/results.json`
- `test-results/staging-readiness-template-2026-11-18/readiness.json`
- `test-results/staging-readiness-implementation-2026-11-18.json` (source and evidence hashes)

## Delivery state and continuation

Changes remain local on `codex/product-foundation-2026-11-17`. The GitHub workflow has not run remotely. P0's Linux/full-browser gate and P1's real environment prerequisites are externally blocked. P2 cannot execute without isolated staging.

## Subsequent local adapter increment

P5's project-adapter skeleton is now implemented under `scripts/product/`, with a versioned schema, the `project:inspect` command and [configuration documentation](project-configuration.md). The default descriptor derives from the existing centralized Zeouf configuration and public-safe runner; legacy exports and CI output keys remain compatible. The existing mapping validator now accepts an explicit project/root scope while retaining its strict Zeouf defaults.

Seven additional regressions cover default compatibility, a temporary static second-project harness, source hashes, rejected secret/command fields, mapping isolation and traversal/junction containment. The harness is not a real application onboarding pilot. Inspection never executes project files, authorizes a run or enables another app's agents. Source revisions are declared metadata; live source identity is not inferred.

The latest complete gate passed **124 script regressions**. A fresh browser verification after adapter integration again passed **5/5 selected public-safe Chromium checks** with zero retries. Repeated browser stages do not add testcase coverage. Latest evidence is `test-results/product-local-check-2026-11-18.log`, `test-results/project-adapter-browser-2026-11-18/results.json`, `test-results/project-adapter-inspection-2026-11-18.json` and `test-results/product-local-progress-2026-11-18.json`.

Next independent local work is P4's behavior-mutation evaluation and P6's immutable revision/run contracts, followed by the tester editing workflow. Full P5 acceptance still requires an explicitly selected second app and actual onboarding/execution evidence. Current Zeouf agents retain their existing scope.
