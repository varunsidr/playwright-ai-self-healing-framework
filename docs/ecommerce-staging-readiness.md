# Staging readiness checklist

## Protected Zeouf Preview

The manual **Zeouf protected Preview readiness** workflow uses [`config/ecommerce-staging.preview.json`](../config/ecommerce-staging.preview.json). You can also run it from **Playwright Tests** with `staging_preview` enabled. It checks the exact immutable Preview and GitHub deployment from the staging handoff, then checks `/api/health` for the configured website revision, `staging` environment and catalog project. A verified health endpoint allows a narrow Playwright API and Chromium health smoke while readiness can still report missing prerequisites. The reviewed framework baseline still gates full staging acceptance.

Put the Vercel automation credential in the GitHub `zeouf-staging` environment as `VERCEL_AUTOMATION_BYPASS_SECRET`. The readiness request sends it only to the verified Preview origin with redirects disabled. The browser smoke uses a host-specific in-memory cookie scoped to `/api/health`, with Playwright trace, screenshot and video capture disabled. The workflow retains only the readiness report. Keep the environment limited to trusted workflow refs. [Vercel automation access](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

```powershell
npm run staging:ecommerce:readiness -- config/ecommerce-staging.preview.json test-results/protected-preview-readiness --preview-probe
```

This read-only probe is safe to run while the full readiness inputs are incomplete. The health response identifies the configured catalog project. A guarded public browser check on 11 December 2026 observed the production catalog project recorded in the Preview config. Verifying applied staging permissions and database isolation still requires staging evidence. The dedicated test accounts, fixtures, cleanup and controlled inbox have their own readiness checks.

The P1 readiness command now checks a versioned staging configuration, secret references, bound evidence and optional read-only deployment probes. The staging flag records operator confirmation; it cannot prove that a deployment uses a separate database. Hosted acceptance remains unassessed until the real journeys execute.

| Prerequisite  | Required configuration/evidence                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Website       | Separate HTTPS deployment; Git repository, exact website SHA and immutable deployment identity                                                                                                                     |
| Database      | Separate Supabase project reference, independently compared with production; applied migrations/grants and RLS verification                                                                                        |
| Customers     | Two disposable confirmed customer identities for ownership checks; secret-store references for credentials                                                                                                         |
| Administrator | Disposable admin identity with the minimum required permissions; secret-store references                                                                                                                           |
| Signup inbox  | Controlled inbox and a verified method of retrieving confirmation links for run-owned recipients                                                                                                                   |
| Fixtures      | Run namespace, predictable products/stock, seed procedure and ownership ledger                                                                                                                                     |
| Cleanup       | Idempotent cleanup of run-owned accounts/orders/reviews/storage only; interruption recovery and verified empty ownership ledger                                                                                    |
| Providers     | Isolated provider settings; test-mode payment only if the application has payment; bounded opt-in assistant usage                                                                                                  |
| CI            | `ECOMMERCE_BASE_URL`, `ECOMMERCE_STAGING_CONFIRMED`, disposable user credentials in existing variables/secrets; admin/inbox/reset contracts must be defined from the actual website before adding new secret names |

Record each item as missing, configured, operator-attested or independently verified, with a timestamp, verifier and evidence reference. Store no credential values in the checklist. A configured URL and a healthy endpoint do not prove database isolation or readiness for writes.

## Configure and inspect readiness

Copy `config/ecommerce-staging.example.json` to `config/ecommerce-staging.json` and fill its non-secret fields. The local file and `config/staging-evidence/` are ignored by Git. The example deliberately has null prerequisites and confirmation disabled. Secret fields contain environment-variable names only, never values. The runtime schema is `config/ecommerce-staging.schema.json`; unknown fields are rejected without logging their values.

```powershell
# Offline inspection: no network requests and no model calls.
npm run staging:ecommerce:readiness -- config/ecommerce-staging.json test-results/staging-readiness-01

# Optional read-only identity and health probes, after local prerequisites pass.
npm run staging:ecommerce:readiness -- config/ecommerce-staging.json test-results/staging-readiness-02 --probe
```

Each invocation requires a new report directory and writes `readiness.json` and `readiness.md`. Missing prerequisites return exit code 1. A fully configured and successfully probed report returns `ready-for-operator-review`; it never grants write permission or claims hosted acceptance. The offline command always leaves deployment identity unverified.

The deployment ID must resolve through the website repository's GitHub API to the configured SHA, origin and a successful Vercel `Preview` or `Staging` environment. Production records, public-origin aliases, mismatched builds and failed statuses are rejected before health requests. The build must match the reviewed requirement baseline; reviewing a newer website version and updating that baseline is a separate step. GitHub credentials are sent only to GitHub, never to health or inbox origins. Health requests follow no redirects and require the real JSON contract. No database, inbox or provider endpoint is called by this command.

## Evidence format and limits

For each evidence field, supply `{ "file": "staging-evidence/cleanup.json", "sha256": "<64 lowercase hex characters>" }`. Paths are relative to the configuration directory and must remain inside it after resolving symlinks. Hidden files, traversal, absolute paths and files above 1 MiB are rejected. Calculate the digest after saving the final bytes, for example with `Get-FileHash -Algorithm SHA256`.

Each supplied JSON summary uses this shape, with its actual kind, reviewed SHA, project reference, run namespace and observation time:

```json
{
  "schemaVersion": 1,
  "kind": "cleanup",
  "passed": true,
  "checkedAt": "2026-11-18T00:00:00Z",
  "websiteRevision": "<reviewed 40-character SHA>",
  "databaseProjectRef": "<20-character staging reference>",
  "runNamespace": "zeouf-staging-your-run"
}
```

Required kinds are `databaseIsolation`, `migrations`, `permissions`, `inboxDelivery`, `fixtures` and `cleanup`. Retain the actual service-run evidence separately and create a summary only after observing that prerequisite. The checker validates integrity and target binding; supplied summaries are **operator-attested**, not independent proof of backend behavior. Distinct project references do not establish which database the deployed website actually uses. No attestation is fabricated by the tool.

The three identities must have distinct populated email values and referenced passwords. Defaults are `ECOMMERCE_TEST_USER_EMAIL/PASSWORD`, `ECOMMERCE_SECOND_USER_EMAIL/PASSWORD` and `ECOMMERCE_ADMIN_EMAIL/PASSWORD`; the inbox reference defaults to `ECOMMERCE_INBOX_TOKEN`. These are framework credential references, not invented website endpoints. Customer confirmation, admin authorization and inbox delivery still require the appropriate real setup/evidence.

## Full-suite and browser guards

`scripts/verify-ecommerce-staging.js` now requires `ECOMMERCE_STAGING_CONFIG` in addition to the existing explicit staging confirmation and customer credentials. It verifies that the suite URL/customer match that configuration, runs the full read-only readiness probe, and retains a fresh report under `test-results/staging-preflight-<id>/`.

After successful local preflight, set `ECOMMERCE_STAGING_READINESS_REPORT` to the report path printed by the command before running staging tests. Browser fixtures require a matching successful report less than one hour old. Missing/edited configuration, stale reports, different origins and flag-only invocation keep server writes blocked and stateful tests skipped. The report itself grants no write authorization: explicit operator confirmation is still required. Tests interrupted beyond that hour require a fresh preflight.

In GitHub Actions, the staging preflight is a separate step, and full-suite execution depends on its success. It supplies the report path and verified website revision to the browser step. GitHub, admin, second-customer and inbox credentials are restricted to preflight; existing browser tests receive only their customer credentials. Future P2 tests that need other roles require deliberate fixture/configuration integration.

For CI, set repository variable `ECOMMERCE_STAGING_CONFIG` to a reviewed configuration file available in the checkout, for example `config/staging/zeouf.json`, and provide the named credentials as secrets. Non-secret reviewed configuration/evidence summaries may be versioned in that location; do not commit raw service evidence containing secrets. Leave `ECOMMERCE_STAGING_CONFIRMED` disabled until separate staging and cleanup are actually established. The workflow change has local policy-test coverage; it has not been run remotely.

For pinned read-only deployment diagnostics:

```powershell
node scripts/ecommerce-repair/deployment.js diagnose <website-deployment.json> <new-diagnostic-file.json>
```

Supply the deployment record itself, not the containing preflight wrapper. The command verifies its GitHub identity, requests health without following redirects, validates the JSON contract and writes sanitized evidence even when health fails. A nonzero exit means access/identity is unresolved. It never changes hosting settings, sends bypass credentials or switches to a public alias. The captured production deployment record supports read-only observation only; it is not authorization for staging writes.
