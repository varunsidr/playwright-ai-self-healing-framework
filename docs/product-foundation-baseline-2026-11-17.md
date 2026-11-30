# Product foundation integration — 17 November 2026

Implementation branch: `codex/product-foundation-2026-11-17`, based on main `a7c6dda`, integrating the changes from pilot commit `95e772f`. Changes are local and uncommitted; neither source commit identifies the resulting working tree. Consult the source hashes in `test-results/product-foundation-baseline.json` for the tested inputs.

## Delivered

- Reconciled the branches through a three-way application of the pilot commit. Main's expanded evaluation, interactive inspection, search synchronization and Linux matrix are retained.
- The manual observation workflow now freezes trusted original CI artifacts for the local ChatGPT-authenticated handoff. The separate API-based repair workflow remains opt-in.
- Added `observe:ecommerce:local`; report rebuilding and reviewed aggregation still use `observe:ecommerce`. Existing agent, inspection and matrix commands remain available.
- Consolidated model protocol parsing so agent evaluation and repair observation share one parser, preserving usage/tool-event semantics.
- Added P1 deployment diagnostics: strict health JSON validation, bounded response reading, sanitized redirect evidence and an explicit `diagnose` command. Capture and local handoff reject HTML login pages and arbitrary HTTP 200 responses before model execution.

## Verification and limits

The integrated P0 quality gate passed: formatting, lint, typecheck, static analysis, mapping validation and 99 script regressions. Deployment diagnostics add further regressions; consult the final quality-gate log and machine manifest for current totals/results.

The fresh Windows matrix ran all 20 selected checks without retries: **14 passed and 6 failed**. All five Firefox checks failed at browser launch with `spawn UNKNOWN`. One WebKit check failed at browser launch with process exit code `3236495362`; the other four WebKit checks passed. Chromium and mobile Chromium passed all ten checks. These are browser-launch failures, and remain failed outcomes. Docker's Linux engine is unavailable, so the supported Linux fallback was not run. P0's full browser verification gate remains blocked; the integrated code and deterministic checks are locally verified.

Read-only live diagnosis revalidated the saved deployment identity with GitHub. Its health endpoint returned **HTTP 302 to `https://vercel.com`**. This is consistent with a hosting access gate; the exact hosting setting has not been inspected or changed. Redirect paths/query values are excluded from evidence. No model call or hosting change was made.

Evidence:

- `test-results/product-p0-check.log`: initial successful integrated quality gate.
- `test-results/product-foundation-check.log`: final gate after diagnostic changes.
- `test-results/product-p0-matrix/results.json` and `product-p0-matrix.log`: original complete matrix outcomes and browser artifacts.
- `test-results/product-deployment-diagnosis.json`: verified deployment identity and sanitized health result.
- `test-results/product-foundation-baseline.json`: commands, source hashes, capability status and blockers.

## Current capability status

| Capability                                                         | State                                                                                          |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Integrated subscription pilot and existing agent tooling           | Implemented; deterministic policy/lifecycle tests pass                                         |
| Four-project fresh browser matrix                                  | Partially verified; browser-launch failures and Linux fallback unavailable                     |
| Deployment diagnostics                                             | Implemented and tested, including a real read-only probe                                       |
| Full P1 staging readiness                                          | Not complete; staging configuration, identities, inbox and cleanup verification still required |
| Real CI repair observation                                         | Not executed; reachable pinned deployment and fresh eligible default-branch evidence required  |
| Hosted critical-journey acceptance                                 | Not executed; isolated staging prerequisites required                                          |
| Visual editor, immutable editable revisions, second-app onboarding | Planned; not implemented in this increment                                                     |

Historical case linkage (137/140), controlled model evaluation (40 cases) and older backend/browser passes retain their documented scopes and dates. They were not repeated here and do not establish acceptance of this working tree.

Next: enable a supported Linux browser environment, complete P1 staging readiness, and keep the pinned deployment access blocker explicit. Follow `PRODUCT_IMPLEMENTATION_PLAN.md` for subsequent implementation packages.
