# Project configuration adapter

This is the locally implemented P5 adapter skeleton. It validates configuration and linked inventories for the existing Zeouf framework and an explicitly supplied local project root. It does not onboard a real second application, generate profiles, discover a website or run tests. Existing Zeouf commands retain their fixture, public-safe allowlist and authorization guards.

```powershell
# Inspect the default adapter, using the existing centralized Zeouf source configuration.
npm run project:inspect

# Inspect an explicitly configured project. No application/source files are executed.
npm run project:inspect -- <project.json> <framework-root>
```

The contract is `config/project.schema.json`. Supply schema version 1, a stable ID/name, repository, declared website revision, credential-free HTTPS origin, Playwright config/project/specRoot/seed/fixture, case/check manifest paths, supported execution modes, explicit public-safe files, secret environment references and agent-support state. File paths are relative to the supplied root; traversal, hidden paths, oversized files and symlink/junction escapes are rejected. Configuration contains no shell commands or secret values.

`specRoot` is a directory such as `tests/ecommerce` or `checks`. The existing manifest validator now accepts an explicit project/root scope; its default remains strictly Zeouf. Cases and check IDs must retain reviewed file links, and referenced files must exist inside the configured root. Other-app agent support must remain `not-configured`; enabling actual profiles and a new execution adapter requires a separately reviewed implementation and explicit app selection.

Inspection produces configuration/input hashes, inventory counts and supported tiers, with `executionAuthorized: false` and `hostedAcceptance: not-assessed`. The website revision is declared metadata, not independently verified against a live build or checkout. A supported tier does not grant permission to use it.

The Zeouf adapter builds its descriptor from `config/ecommerce-project.json` and the existing public-safe runner. The legacy `scripts/ecommerce-project.js` validates that descriptor while retaining its original exports and CI output keys. Domain-specific page objects, fixtures, catalogs, runners and agent instructions remain in place.

Local tests use a temporary static harness with different project/root names and source files that would throw if executed. This proves configuration/mapping isolation only. Second-app execution, authentication setup, real onboarding effort and portability remain unverified. P6 revisions and P7 visual editing are not implemented by this adapter.
