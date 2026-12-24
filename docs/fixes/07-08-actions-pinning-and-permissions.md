# Fixes #7 and #8: pin GitHub Actions to commit SHAs, add Dependabot, and narrow `id-token: write`

**Branch:** create `ci/pin-actions-and-permissions` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review items:** #7 and #8 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problems
- **#7:** every third-party action is referenced by a movable tag (`@v4`, `@v2`, `@v7`). Whoever controls that tag can change the code that runs in jobs that can assume our AWS deploy roles. Also, nothing keeps dependencies up to date: the repo has 33 open Dependabot alerts.
- **#8:** `deploy-backend.yml` grants `id-token: write` at the **workflow** level, so the pull-request test job can also mint OIDC tokens. `deploy.yml` already does this correctly, granting it on the deploy job only.

## 1. Pin every `uses:` to a full commit SHA. Same major version, no upgrades.
The reviewer resolved these SHAs from GitHub. **Use them exactly as written. Don't look up or substitute others.** Each SHA is the commit that the moving major tag currently points to, so behaviour doesn't change. Version upgrades come later as Dependabot PRs.

Format: `uses: owner/repo@<40-char-sha> # vX.Y.Z`

| Current reference | Replace with |
|---|---|
| `actions/checkout@v4` | `actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0` |
| `actions/checkout@v7` (codeql.yml) | `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` |
| `actions/setup-node@v4` | `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0` |
| `actions/upload-artifact@v4` | `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2` |
| `actions/download-artifact@v4` | `actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4.3.0` |
| `aws-actions/setup-sam@v2` | `aws-actions/setup-sam@f84ec7d548307efafe33230528756de3c5841a17 # v2` |
| `aws-actions/configure-aws-credentials@v4` | `aws-actions/configure-aws-credentials@7474bc4690e29a8392af63c5b98e7449536d5c3a # v4.3.1` |
| `github/codeql-action/init@v4` | `github/codeql-action/init@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7` |
| `github/codeql-action/analyze@v4` | `github/codeql-action/analyze@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7` |

Apply this to **every** occurrence in `.github/workflows/deploy.yml`, `deploy-backend.yml` and `codeql.yml`. Leave the commented-out example line in `codeql.yml` (`#   uses: actions/setup-example@v1`) as it is, or delete it. Don't pin it.

## 2. Add `.github/dependabot.yml`
```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      github-actions:
        patterns: ["*"]

  - package-ecosystem: npm
    directory: /frontend
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
    groups:
      frontend-minor-patch:
        update-types: ["minor", "patch"]

  - package-ecosystem: npm
    directory: /backend
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
    groups:
      backend-minor-patch:
        update-types: ["minor", "patch"]

  - package-ecosystem: npm
    directory: /iac
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
    groups:
      iac-minor-patch:
        update-types: ["minor", "patch"]
```
Dependabot keeps the `# vX.Y.Z` comments up to date when it bumps SHA-pinned actions.

## 3. Narrow `id-token: write` in `.github/workflows/deploy-backend.yml`
- Top-level `permissions:` becomes **only** `contents: read`.
- Add a job-level `permissions:` block to the `deploy` job with `id-token: write` and `contents: read`, exactly as `deploy.yml` does for its deploy job.
- `test-and-lint` inherits the top-level `contents: read`. Don't give it its own block.
- Don't change any other part of the workflow.

## 4. Docs
In `README.md`, under the CI/CD line, add one short sentence: third-party actions are pinned to commit SHAs and kept current by Dependabot (`.github/dependabot.yml`). Nothing else.

## Done when
- [ ] `grep -nE '^\s*(-\s*)?uses: [^#]*@v[0-9]' .github/workflows/*.yml` prints nothing. Every active `uses:` is a 40-character SHA.
- [ ] Every pinned line ends with a `# vX…` comment that matches the table.
- [ ] `grep -n 'id-token' .github/workflows/*.yml` shows it **only** inside the `deploy` jobs of `deploy.yml` and `deploy-backend.yml`.
- [ ] The YAML is valid. Run `python3 -c "import yaml,sys; [yaml.safe_load(open(f)) for f in sys.argv[1:]]" .github/workflows/*.yml .github/dependabot.yml`. If `actionlint` is installed, run it too.
- [ ] `git diff main --stat` shows only:
  - `.github/workflows/deploy.yml`
  - `.github/workflows/deploy-backend.yml`
  - `.github/workflows/codeql.yml`
  - `.github/dependabot.yml` (new)
  - `README.md`
- [ ] Commit with `ci: …` messages. Not pushed.
