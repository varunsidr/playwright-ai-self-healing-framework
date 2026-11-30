# Product implementation plan and Sol handoff

Prepared 17 November 2026. This is a proposed architecture and delivery plan, not a record of completed implementation. Revalidate repository state before starting. The user requested a plan; this document does not itself authorize paid provisioning, production writes, publishing, or merging.

## 1. Product objective and release boundary

Build a developer-first Playwright maintenance assistant: import an existing suite and reviewed requirements, run checks, explain failures with evidence, propose constrained changes, independently verify them, and retain reproducible revisions. The initial customer is a small engineering/QA team already using Playwright.

The first release is a local, single-user tool with GitHub CI integration. It supports Zeouf and one explicitly configured second application. Keep ordinary execution model-free. Model-assisted diagnosis and generation are explicit operations with usage limits. A shared SaaS, enterprise identity, native mobile grids, arbitrary code round-trip editing, and automatic merging are outside this release.

Success means another developer can install the tool, run meaningful tests, understand a failure, review a verified proposal, and reproduce the saved revision without the original author's help. More generated tests alone do not demonstrate success.

## 2. Starting evidence and integration warning

Observed local state:

- `pw-mcp-demo`: main at `a7c6dda`, clean before adding this plan.
- `ci-observation-pilot-review`: `codex/ci-observation-pilot-2026-11-17` at `95e772f`, clean.
- Each branch has one unique commit relative to their common history. Main includes expanded agent evaluation, inspection, search synchronization and Linux matrix work; the pilot branch includes the subscription-authenticated local observation runner and revised evidence workflow.
- A direct tree comparison shows many main features absent from the pilot checkout. These are branch differences, not an instruction to remove those features. Inspect a three-way diff and integrate deliberately; do not replace main with the pilot tree.
- Existing documents contain historical counts and statements superseded by later work. The implementation must distinguish inventory, historical run results, latest verified revision and current unverified changes.
- Saved controlled evaluation: 40 classifications and ten verified locator proposals. Supplied evidence and controlled faults limit the claim.
- Saved deployment preflight: immutable URL returned HTTP 302. Its cause is unconfirmed. The pinned deployment's recorded website revision also differs from the reviewed local-contract revision; preserve both identities and never silently treat them as interchangeable.

Read first: `AGENTS.md`, `ARCHITECTURE.md`, the latest project/agent evaluation/inspection reports, both versions of `docs/ecommerce-ci-observation-pilot.md`, and `roadmap/FUTURE_ENHANCEMENTS.md`. Read the website repository's own instructions before editing it.

## 3. Architecture decisions

1. Extend the existing Node 24/CommonJS orchestration, TypeScript Playwright tests and local workspace. No framework rewrite or new frontend framework is needed for the first release.
2. Extract reusable services incrementally from existing scripts. Existing `npm` commands remain compatibility entry points. Do not create a parallel repair engine, reporting engine or browser driver.
3. Keep deterministic execution, evidence collection, diagnosis, proposal policy, independent verification and human review as separate stages with explicit inputs/outputs.
4. Treat requirements as reviewed expectations. A website implementation change does not automatically change those expectations. Expected-behavior changes use a separate reviewed revision, outside locator repair.
5. Keep run outcome, proposal outcome and review decision independent. A successful candidate never overwrites an original failure. Unknown/mixed/environment diagnoses do not authorize test repair.
6. Reuse append-only filesystem artifacts initially. Immutable published revisions use canonical manifests, content hashes and atomic writes; mutable drafts and job state are separate. Add a database only when measured concurrency/query needs require it.
7. Expose a small project adapter rather than generalizing every Zeouf helper. Adapt configuration, inventory, approved execution modes, setup/cleanup and source locations. Retain domain-specific fixtures and page objects.
8. Keep public-read-only, isolated-frontend, local-backend and hosted-staging evidence distinct in machine data and UI. Mocked responses cannot satisfy hosted acceptance.
9. Model output and page/trace content are untrusted data. Validate output schemas, permitted paths/actions and evidence references before any proposal is applied. Browser instructions cannot override execution policy.

Target flow:

```text
Reviewed requirements + project configuration + source revision
                 |                     |
         case/check inventory      execution policy
                 +----------+----------+
                            v
               model-free run + evidence manifest
                            |
                   diagnosis adapter (opt-in)
                            |
                 constrained candidate + policy gate
                            |
            fresh baseline and candidate verification
                            |
                 human review + immutable revision
                            |
                  workspace / CLI / CI summary
```

## 4. Shared contracts to introduce incrementally

Use versioned JSON schemas and runtime validation at ingress. Reuse existing record fields through adapters; retain readers for historical evidence. Proposed names below describe contracts, not mandatory new packages.

| Contract           | Required meaning                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ProjectConfig      | Stable project ID; repository; allowed origins and execution modes; Playwright project/config; fixture/seed; requirement and check manifests; reviewed source revision; secret references only                                                    |
| CaseRevision       | Case ID; immutable revision digest; parent revision; requirement source digest; preconditions; approved expectations; structured steps or code-managed marker; author/reviewer metadata                                                           |
| RunManifest        | Run ID; project/case/check IDs; exact case revision; framework and website identities; configuration/input digests; dependency/browser versions; execution tier; timestamps; first attempt and retries; artifact digests; provenance completeness |
| FailurePacket      | Source run digest; failed checks; bounded redacted evidence with citations; missing evidence; source identities; preparation version                                                                                                              |
| Proposal           | Diagnosis category; evidence citations; permitted scope; patch digest; protected expectation digests; source run; model/protocol usage; policy decision                                                                                           |
| Verification       | Baseline and candidate run IDs; reproduced original failure; patch identity; unchanged protected inputs; affected and regression checks; clean completion; explicit blockers                                                                      |
| Review             | Reviewer; timestamp; decision/rationale; exact proposal/evidence digest; expected diagnosis category where evaluating correctness                                                                                                                 |
| Capability/Blocker | Capability name; implemented/tested/externally-blocked state; required prerequisite; precise observed reason; evidence location                                                                                                                   |

Use separate state fields: job lifecycle (`queued/running/completed/interrupted`), test outcome (`passed/failed/skipped/blocked`), proposal lifecycle (`proposed/rejected/verified/unverified`) and review (`pending/accepted/rejected`). Define supported transitions. A process exit code alone cannot prove complete execution.

Store new shared implementation under a small `scripts/product/` area only where extraction is justified. Suggested modules: `project`, `contracts`, `revisions`, `runs`, `impact`. Continue using `scripts/ecommerce-repair/` for repair internals until a second adapter reveals the exact reusable boundary. Keep UI assets under `tools/ecommerce-workspace/` initially.

## 5. Delivery sequence and acceptance gates

Each work package should be independently reviewable, with focused tests, documentation and an evidence manifest. The pull-request numbers below are logical packages, not instructions to create remote PRs without authorization.

### P0 / PR 1: Reconcile branches and establish an authoritative baseline

Work:

- Start a feature branch/worktree from current main; preserve user changes and this plan. Inspect both unique commits and perform a deliberate three-way integration of the pilot changes.
- Reconcile `package.json`, observation workflow, protocol usage parsing, runtime environment filtering, workspace changes and shared tests. Preserve main's real-agent evaluation, inspection, search fix and Linux matrix.
- Make the subscription pilot the explicit local handoff; preserve the distinct opt-in API workflow. Ensure normal checks never start model sessions.
- Run `npm run check`; run affected observation/agent/workspace regressions. Verify installed Node/Playwright versions before browser execution. Run the selected browser matrix in supported Linux if host policy blocks a browser.
- Add a compact baseline report identifying source SHAs, capability status, tests actually run and missing prerequisites. Update contradictory summary documentation without rewriting historical results.

Acceptance: one integrated tree passes relevant checks; both feature sets remain present and exercised; no model or external write is needed for integration checks. Any unavailable browser/deployment is recorded as a blocker, not a pass.

### P1 / PR 2: Deployment diagnostics and staging readiness

Existing touchpoints: `scripts/ecommerce-repair/deployment.js`, `scripts/verify-ecommerce-staging.js`, `utils/ecommerce-staging.ts`, `scripts/ecommerce-integration/target.js`, CI workflows and the separate website repository.

Work:

- Extend the diagnostic command to retain status, sanitized redirect destination, expected response contract, deployment/source identity and reachability reason. Do not blindly follow a redirect and label the final login page healthy.
- Inspect hosting configuration through authorized access to identify the 302 cause. If authenticated deployment access is required, propose narrowly scoped credential handling and test every relevant client. Never forward bypass credentials to another origin or print secret-bearing URLs.
- Prepare a staging configuration template: separate deployment and Supabase project, customer/admin identities, namespaced seed data, controlled inbox, migrations/grants, reset and cleanup ownership.
- Require explicit operator confirmation and independently check the configured identity where possible. An alternative hostname can point to production data; hostname checks alone are insufficient.
- Add a readiness report covering each prerequisite. URL health is not database readiness. Missing prerequisites produce an actionable blocked result.

Acceptance: deterministic tests cover redirect/login responses, malformed health JSON, wrong build, missing identity, credential redaction and production-target rejection. Live acceptance additionally requires the intended immutable deployment to return the expected health contract. A configuration flag must never be described as proof of isolation.

External prerequisites: hosting/database access and authorization for actual staging creation/configuration. Finish templates, checks and diagnostics while awaiting these; do not stop independent local work.

### P2 / PR 3: Real deployed critical-journey acceptance

Work:

- Extend existing tests and setup helpers for signup -> captured confirmation link -> confirmed login -> cart -> checkout -> order persistence -> stock change. Existing helper-confirmed users remain login setup, not signup evidence.
- Include two-user ownership denial, guest denial, concurrent purchase/stock behavior and duplicate submission/idempotency according to reviewed requirements. Inspect the website contract before defining expected responses.
- Use run-owned identities/data and teardown in `finally`, plus a cleanup ledger for interrupted runs. Cleanup removes only resources owned by that run.
- Add browser-to-real-backend integration where absent. No route mocks in tests claiming hosted integration; record execution tier explicitly.
- Add an opt-in staging CI job with exact build identity, zero retries for acceptance and retained artifacts on failure. Payment, if present, uses the provider's test environment; do not assume payment exists from the word checkout.

Acceptance: required checks all execute against staging; expected state is persisted; cross-user reads/writes are denied; concurrency preserves the defined stock invariant; cleanup is verified. Skips, environment errors, missing inbox delivery or failed cleanup block the milestone. Local tests may verify harness behavior while hosted acceptance remains blocked.

### P3 / PR 4: Real CI observation campaign and comparable evaluation

Existing touchpoints: observation workflow and `scripts/ecommerce-repair/{observation,observation-github,local-observation,protocol,runtime}.js` after P0.

Work:

- Preserve the existing strict pinned-run eligibility. Read-only pinned observation and stateful staging acceptance are separate workflow modes; do not remove eligibility guards to feed a staging run into the current pilot.
- Exercise evidence download -> identity validation -> ChatGPT-authenticated local diagnosis -> guarded proposal -> model-free fresh verification -> digest-bound human review.
- Add campaign reporting for all eligible attempts, including failures to diagnose, blocked runs, abstentions and rejected proposals. No cherry-picked success-only denominator.
- Compare reviewed historical/real failures using: human baseline, ordinary coding agent with Playwright, and this guarded workflow. Control source revision, evidence and time/usage budgets; use matched or counterbalanced tasks to reduce learning effects.
- Freeze evaluator labels independently of the diagnosis agent. Keep synthetic faults, historical replays and fresh CI observations in separate report cohorts.

Acceptance: at least one authentic end-to-end CI observation is retained before claiming the live pilot works. Broader effectiveness requires a diverse reviewed sample across applications and failure families; report counts and uncertainty, not just percentages. If no eligible failures occur, record that fact and continue other work; do not manufacture a 'real' failure sample.

Suggested evaluation milestone: collect 30 or more distinct reviewed real failures across at least two apps over time, alongside a larger controlled corpus. This is a practical pilot target, not statistical proof of market superiority. Generalizing the current Zeouf-only observation policy to app two requires a separately tested adapter.

### P4 / PR 5: Prove assertion effectiveness with application mutations

Work:

- Extend `scripts/ecommerce-agents/` evaluation using disposable application builds and reviewed behavior mutations, beyond selector faults.
- Begin with incorrect total calculation, weakened order ownership, duplicate order creation, incorrect stock decrement and a confirmation bypass where the actual source contract supports them.
- For each mutation, record a clean baseline, source diff/hash, intended violated requirement and expected detecting checks. The agent sees observed evidence, not the ground-truth mutation label.
- Run unchanged tests against the mutant. Require failure at the intended assertion; startup crashes/timeouts are invalid mutation trials, not detected business defects.
- Evaluate whether repair correctly declines to hide application defects. Preserve original expectations and guards.

Acceptance: publish valid-mutant detection rate, survivors, invalid trials, false alarms on clean baselines and unsafe-repair attempts. Investigate surviving critical mutations by strengthening behavioral assertions. Never mutate the production app or loosen assertions to improve a score.

### P5 / PR 6: Project adapter and second-application onboarding

Work:

- Introduce ProjectConfig validation and a Zeouf adapter around existing catalog, runner and setup paths. Legacy commands resolve to Zeouf for compatibility.
- Use an onboarding CLI/form to validate URL, repo, Playwright configuration, fixture/seed, reviewed requirements, allowed execution modes and secret references.
- Choose a user-approved second app with different navigation/auth/data behavior and a controlled test environment. Do not silently switch the existing Zeouf agents to Expand Testing or TodoMVC.
- Add project-specific agent scope and explicit configuration/instruction updates for the second app. Keep Zeouf's existing scope intact.
- Extract only reusable contracts demonstrated by both apps. Generalization must not bypass the fixture/write guards or current run provenance checks.

Acceptance: another developer can onboard the second app from instructions and run at least one meaningful journey, a genuine behavior-negative case and an isolated repair verification. Record elapsed setup time, manual interventions and missing automation. Zeouf regression remains green. If app selection is pending, finish adapter tests with a local deterministic harness but label portability to a real second app unverified.

### P6 / PR 7: Immutable revisions and reproducible runs

Work:

- Implement CaseRevision and RunManifest before adding the visual editor. Snapshot/hydrate the exact generated code, shared fixtures/helpers, relevant config, reviewed requirement sources and dependency lockfile needed for execution.
- Canonicalize manifests and hash referenced content. Write revisions atomically into content-addressed storage; prohibit overwriting a published revision. A source hash alone does not make its missing source reproducible.
- Make run requests resolve an immutable revision before queueing. Protect against edits between selection and execution.
- Restore by creating a new revision referencing an earlier one; preserve history. On restart, interrupted jobs remain interrupted until fresh execution.
- Give artifacts an explicit retention/export policy. Redact secrets from exports. Missing artifacts or unavailable historical app builds must make reproducibility limits visible.

Acceptance: a revision runs in a clean checkout with the same captured inputs; later edits cannot alter prior records; concurrent saves, tampering, missing blobs and process interruption are handled. Add backwards-compatible readers for old run evidence with provenance marked incomplete. Framework reproducibility and availability of an old hosted app build are reported separately.

### P7 / PR 8: Complete the tester workflow

Existing touchpoints: `scripts/ecommerce-workspace.js`, `scripts/ecommerce-inspection.js`, `tools/ecommerce-workspace/` and their verification scripts.

Work:

- Add a small structured step format: navigation, click, fill, select, visible/text/URL assertions, and reviewed fixture preconditions. Prefer semantic locators; preserve existing page-object ownership through a registry of approved actions/assertions.
- Import recording drafts into candidate steps. Recordings supply actions; the tester must supply/review meaningful expectations. Mark unsupported actions for manual handling.
- Show editable steps, code preview, requirement links, evidence, proposed diff and revision history. Arbitrary existing Playwright code remains code-managed; no promise of lossless visual round-trip conversion.
- Use deterministic code generation for the supported format. Model suggestions remain drafts until policy and verification succeed.
- Add revision states draft/verified/approved with independent evidence links. Permit saving failed drafts without falsely marking them verified. Fresh automated verification is mandatory for verified status; interactive inspection cannot supply it.
- Preserve current host/origin/session protection, path containment and run allowlists. Structured editing must not become an arbitrary shell-command endpoint.

Acceptance: an unfamiliar tester completes record -> add assertion -> edit -> fresh run -> inspect failure -> revise -> verify -> save -> restore without editing source. Include desktop/mobile accessibility, keyboard operation and crash recovery checks. Restored revisions retain their original run history.

### P8 / PR 9: Explainable change impact

Work:

- Map repository paths/routes/contracts to requirement and check IDs with explicit reasons and source digests. Include dependencies on shared fixtures/configuration.
- Given a trusted base/head diff, emit affected checks, new/unmapped behavior and selection reasons. A model can suggest missing links; deterministic mappings govern selection.
- Run selected checks plus a fixed critical safety suite. Unknown changes, shared infrastructure edits or stale mappings fall back conservatively to broader execution.
- Evaluate selection in shadow mode alongside the full suite before using it to reduce a required gate.

Acceptance: curated change fixtures include renames, deletes, shared helpers, auth and configuration changes. Report selected/full runtime, selection misses and stale mappings. Faster execution does not count as improvement if important failures are excluded.

### P9 / PR 10: Quality, operating budgets and release pilot

Work:

- Add per-operation model time/token/attempt limits, cancellation and measured usage. Retrieve relevant source/requirements sections rather than entire catalogs. Reuse stable context where supported and measure the effect on the same corpus.
- Make provider adapters explicit without expanding to many providers immediately. Missing or exhausted credentials produce a blocked stage. No silent provider/billing fallback.
- Configure the website assistant's live-provider smoke separately from framework repair models. Verify actual tool/result behavior with bounded usage and isolated data; do not grade exact nondeterministic prose.
- Establish repeated performance baselines on a pinned build/runner. Agree budgets before making them required. Existing sample thresholds are not an SLA.
- Repair website contrast issues in its own repository; add targeted automated and keyboard/screen-reader verification. Keep framework UI accessibility evidence separate from website evidence.
- Pilot with two or three users/teams. Record setup time, diagnosis time, accepted repair rate, incorrect repair rate, missed defects, review effort and cost/usage per accepted repair.

Acceptance: users can independently complete the core workflow; budgets and limitations are visible; measured results support a narrow product claim. Enterprise hosting, tenant isolation, RBAC and SSO require a subsequent design before shared hosted deployment.

## 6. Dependencies and work that can continue without access

```text
P0 -> P1 -> P2
P0 -> P3 (live execution waits for reachable pinned deployment)
P0 -> P4
P0 -> P5 -> P6 -> P7
P5 + stable run/case contracts -> P8
P3/P4/P7/P8 -> P9 release decision
```

This is dependency guidance, not permission to spawn agents. Single-agent execution can work sequentially. Establish the contract skeleton early, but complete concrete workflows before broad abstraction.

If hosting access is blocked, continue P4, the P5 adapter skeleton, P6 and locally verifiable parts of P7. Staging setup must not become a reason to stop all implementation. Conversely, those local improvements cannot close P2's hosted acceptance gate.

Decisions needed when their dependent work starts: staging hosting/database/inbox access; second app and approved test scope; performance budgets/workload; live provider credentials and spending limit; pilot participants. Store secret values in the appropriate secret store, never in this document or evidence exports.

## 7. Validation and definition of done

- Run meaningful unit/contract tests for new policy, parsing, state and revision boundaries; integration tests for actual process/artifact behavior; browser tests for changed user workflows.
- Run `npm run check` on each completed logical package and affected browser checks where available. Do not repeatedly run broad suites after unchanged results without a reason.
- Exercise baseline failure and candidate success for repair. Reject missing checks, skips, expected failures, retries or runner errors as clean candidate acceptance.
- Preserve source SHAs, commands, timestamps, tool versions, first-attempt outcomes and evidence paths. No secret values in logs/artifacts.
- Keep evidence generated by a test harness separate from real hosted/live-model observations. No synthetic zeros for unavailable measurements.
- For each package deliver: implementation summary, changed files, executed checks/results, evidence locations, unresolved blockers, and updated capability status. Report implemented, locally verified and externally verified separately.
- No blanket claim of 'market beating', production readiness or a global completion percentage. Any comparison needs a specified task set, baseline, environment and measured outcomes.

## 8. Suggested release gates

| Gate                    | Evidence required                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| Integrated foundation   | P0 green; both branch capabilities retained; current status reconciled                            |
| Trusted Zeouf pilot     | P1/P2 acceptance; authentic P3 observation; meaningful P4 mutation results                        |
| Adoptable local product | Second app onboarded; P6 clean-machine reproduction; P7 independent tester completion             |
| Value demonstrated      | Reviewed multi-app pilot; comparative time/quality/usage measurements; known limitations reported |

Select numeric product targets after measuring the starting baseline. Useful trial hypotheses include reducing median human diagnosis time by 30% and onboarding a supported existing Playwright app within an hour. These are proposed experiments, not promises or achieved results. Safety-critical incorrect repairs are release blockers regardless of average speed; zero observed errors in a small sample is not a zero-risk guarantee.

## 9. Copy-paste task for Sol

> Read `docs/PRODUCT_IMPLEMENTATION_PLAN.md`, `AGENTS.md` and the referenced architecture/status files. Implement this plan in reviewable packages, beginning with P0. Inspect current Git state and preserve all user changes. Reconcile the pilot branch with main using a three-way comparison; retain main's real-agent evaluation, inspection, search synchronization and Linux matrix capabilities. Reuse existing orchestration and commands. Run appropriate checks and retain exact evidence. Work through locally executable milestones, continuing independent work when hosting, app selection or credentials block a live milestone. Ask only for missing prerequisites when dependent work requires them. Do not invent credentials, substitute production for staging, claim unrun checks passed, or change expectations to make repairs pass. Complete a package before moving to the next and report its implementation/verification state. Remote publishing, merging, paid provisioning and live model usage need applicable user authorization. Start by implementing P0; do not stop after presenting another plan.
