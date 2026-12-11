# Zeouf project status

The reviewed Zeouf catalog has an executable mapping for every case. The protected Preview has separate health and public smoke evidence. Its deployed website revision has a newer requirements snapshot, and hosted acceptance remains pending. See [the staging handoff](https://github.com/varunsidr/Luxury_fashion_ecommerce/blob/08313ffd46d7799b0cd39132e0375d96c6e49d2c/docs/TEST_FRAMEWORK_HANDOFF.md).

## Measured coverage

| Measure                                         |  Current value | Interpretation                                                                              |
| ----------------------------------------------- | -------------: | ------------------------------------------------------------------------------------------- |
| Reviewed BRD requirements                       |            137 | Website baseline `df94db96826c3226abc77422d2234c7d3db92ea1`.                                |
| Designed cases                                  |            140 | Every requirement has a case design.                                                        |
| Cases with some executable coverage             |    **140/140** | Browser, native, local contract, concurrency and opt-in checks.                             |
| Requirements linked to some executable coverage |    **137/137** | At least one scoped check per reviewed requirement.                                         |
| Cases with browser check mappings               | 93/140 — 66.4% | Other cases use native/local checks or need an external prerequisite.                       |
| Mapped browser checks                           |            306 | 130 public-safe and 176 isolated; includes two catalog-delay regressions added 30 November. |
| Local contract checks                           |             68 | Checkout, review, limiter, SQL permissions, countdown and offline assistant smoke.          |
| Real local Supabase integration checks          |             11 | Auth, permissions, transactions/races, Storage and a local confirmation inbox.              |
| Selected browser/device checks                  |             20 | Five read-only journeys across four browser/device projects.                                |
| Cases without executable mappings               |              0 | Opt-in checks retain their execution prerequisites.                                         |
| Fully accepted hosted cases                     |   Not assessed | No staging integration campaign or release acceptance sign-off.                             |

These totals describe the reviewed catalog. Individual branches, opt-in services, and hosted acceptance each require execution evidence.

## Implemented capabilities

- Playwright fixtures/page objects and reproducible public read-only and isolated customer/admin suites.
- BRD requirement → case → executable-check mappings, coverage/backlog generation, raw evidence and batch monitoring.
- Public API smoke checks; checkout/review handler validation and privacy contracts; real local SQL permission tests.
- Native documentation, purchase/restock SQL, UI, catalog, assistant, photo and read-only live checks.
- HTML, JSON, JUnit and Allure outputs, traces and navigation diagnostics; formatting, lint, typecheck and script regression gates.
- Zeouf-scoped planning/generation/healing profiles, controlled repair evaluation and opt-in proposal/verification tooling. These do not establish general autonomous repair reliability.

Main commit `946c128` passed [Playwright CI](https://github.com/varunsidr/playwright-ai-self-healing-framework/actions/runs/48130634579), [local integration](https://github.com/varunsidr/playwright-ai-self-healing-framework/actions/runs/48130634593), and the [browser matrix](https://github.com/varunsidr/playwright-ai-self-healing-framework/actions/runs/48130634171). The coverage changes in this branch have separate local evidence.

## Current verification

The current local contract run passed **68/68** checks. The November isolated baseline passed **176/176 browser checks** and **66/66 handler/SQL contracts**, with zero retries/skips/flaky results and unchanged framework inputs. The November local Supabase integration passed **11/11** and cleaned up its own backend. The selected browser/device matrix passed **20/20**. The offline synthetic benchmark classified **14/14** and independently verified **8/8** locator proposals. The workspace browser run, mobile layout and automated desktop/mobile accessibility checks also passed.

The provisional QA run passed **9/9** Chromium samples on the pinned local artifact. Its worst observations were 1.72 s for home readiness, 2.42 s for the first catalog render, 27.7 ms for click-to-load-more rendering, and 2.44 s for the admin table. The campaign assets totaled 5.53 MiB. Evidence is in `test-results/finish-zeouf-performance-qa-measurement-verified/results.json`. The regular build exited with a Next.js dependency advisory after generating the artifact, so the browser verification ran directly against that artifact on loopback. The build logs and first timing run are retained separately.

The November framework quality gate passed formatting, lint, typecheck, static analysis, mappings and **61 script regressions**. Its evidence is under `test-results/framework-completion-2026-11-09/`.

Historical 9 November native verification passed **267 checks**, including the original 58 contracts. That full native run was not repeated after adding the eight limiter cases. Repeated stages are not additional testcase coverage.

The first isolated run retained 174 passes/two cart-startup failures; readiness fixes passed nine focused repetitions before the clean final run. The failed report remains in `isolated-final/`; the final pass is in `isolated-verified/`. Native evidence is in `native-final/`. Repeated runs/stages are not counted as additional coverage.

Evidence root: `test-results/remaining-coverage-2026-11-09/`. Earlier failures and historical reports remain intact. The last complete public browser baseline, dated 5 November, passed 128/128 checks. A later separate accessibility audit still has serious contrast findings; a green automation run is not WCAG acceptance.

## Execution and acceptance still open

| Case           | Remaining action                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TC-AST-002-02  | The offline SDK exchange passed. The live command requires a Groq test key in its process and records a blocked run when the key is absent.                                           |
| TC-CNT-04-CORE | The component test passed for local expiry, rendering, zero clamping and interval cleanup. Current UI acceptance excludes the unmounted banner.                                       |
| TC-NFR-06-CORE | The [provisional QA budgets](ecommerce-api-performance.md#provisional-qa-budgets) cover the controlled browser workload. Hosted admin query timings and service capacity remain open. |

The two purchase/stock race cases now have real local concurrency evidence. Full hosted acceptance still requires real deployed auth/ownership/RLS, applied migrations/grants, browser login-to-checkout, persisted checkout/stock, private storage, distributed limiter, scheduler and external provider verification. The local backend tier proves its stated service contracts, not complete hosted acceptance. Main-site tests remain read-only.

Known website quality work includes serious contrast findings in all 15 earlier route/viewport audit observations, further accessibility/screen-reader review, reviewed visual baselines and broader cross-browser journeys. The selected four-project matrix now passes; website contrast findings remain unrepaired.

## Next project milestone

The recorded Preview is `4e1a3acc31c36499efbb3a71100927fa3480fff1`. Its traceability snapshot adds `OPS-12` through `OPS-18` and changes 24 existing requirement statements, QA focus entries, priorities or implementation states. Review that revision and its case mappings before using it for full acceptance. The hosted runner needs direct staging PostgreSQL access, confirmed disposable A/B customers, a disposable admin, a controlled inbox adapter, and a reviewed run-owned fixture/cleanup manifest. The framework Preview smoke and the website runner use different input names.

Run the live assistant check with `npm run test:ecommerce:assistant:live -- <clean-reviewed-website> <new-evidence-directory>` once the staging `GROQ_API_KEY` is supplied privately to that process. The check sends one fictional shopping prompt, uses only an in-memory catalog, and records the model, request count and assertion outcomes.

The local tester screen now supports case browsing, safe batch runs and retained evidence. The broader roadmap still includes generic application onboarding, visual recording/editing, tester takeover/resume, immutable editable test revisions and independently measured AI repair reliability. See [future enhancements](../roadmap/FUTURE_ENHANCEMENTS.md). These remain separate from the delivered local interface.

For exact new assertions, scopes and commands, see [plan 28](../specs/ecommerce/28-local-contract-completion.md), the [backlog](../specs/ecommerce/automation-backlog.md) and the [tester guide](ecommerce-tester-guide.md).
