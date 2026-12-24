# Fix #1: serve the home page properly, and bring the live distribution under CDK

Review item #1 (P0). Measured read-only on 2026-12-21; the reference files are in `reference/01/`.

## What is wrong (measured)
- `aditya.weinventify.com` is CloudFront distribution `E2GV3YO0H8G1TK`, **made by hand in the console**. `PortfolioStack` only references it (`fromDistributionAttributes`), so none of the distribution settings in `portfolio-stack.ts` reach the live site, and the README describes infrastructure that is not running.
- The live distribution has **no default root object**. `/` reaches S3 as an empty key, S3 answers 403 (CloudFront's access has no `s3:ListBucket`), and the one error rule `403 → /index.html, 200` serves the home page. `curl -I /` shows `x-cache: Error from cloudfront`.
- **Every path returns 200 with the home page**: `/nope`, `/robots.txt`, `/favicon.ico` (the real icon is `/favicon.png`). These are soft 404s for search engines, and a WAF block also comes back as the home page.
- What the code doesn't know about: a WAF web ACL created by the console (3 AWS managed rule groups), the origin access control `E1J81458BA6GC3`, the alias `A`/`AAAA` records in the `weinventify.com` zone (shared with desitongue and rangmaati), and the `Name` tag.
- CI cannot change the distribution today: `PortfolioCdkExecPolicy` (tightened in fix #4) grants no CloudFront actions.

## Options
| | Import into CloudFormation (recommended) | New CDK distribution + move the domain (review's option a) | Fix by hand + honest README (review's option b) |
|---|---|---|---|
| Downtime | None: import only reads; later changes are in-place updates | A window while the alias moves | None |
| DNS | Untouched | `A`/`AAAA` changes in the shared zone | Untouched |
| WAF, cert, OAC | Kept as they are | Re-attach WAF, new OAC, hand edit of the bucket policy | Kept |
| Code matches live | Yes | Yes | No; #2's headers would be by hand too |
| Owner steps | Deploy the OIDC stack once; run `cdk import` once | Several, including DNS | Console edits |

## Recommended rollout (import)
Each step is its own PR or owner action. The owner's AWS steps use `--profile personal`.

**PR 1: static files (CI deploys).** Nothing in `iac/`.
- `frontend/public/404.html`: a standalone page (no Angular), `noindex`, links home, absolute `/favicon.png`, light and dark via `prefers-color-scheme`.
- `frontend/public/robots.txt` (allow all, point at the sitemap) and `frontend/public/sitemap.xml` (one URL: `https://aditya.weinventify.com/`).
- A real `favicon.ico`. While here: `favicon.png` is a 322 KB 1024×1024 JPEG named `.png`; replace it with a small real PNG.
- Must ship **before** PR 3: once the error rule points at `/404.html`, the file has to exist.

**PR 2: exec policy (owner deploys `PortfolioOidcStack` by hand, not CI).** Add to `PortfolioCdkExecPolicy` (`reference/01/exec-policy-snippet.ts.txt`):
- On `arn:aws:cloudfront::891377078590:distribution/E2GV3YO0H8G1TK` only: `GetDistribution`, `GetDistributionConfig`, `ListTagsForResource`, `UpdateDistribution`, `TagResource`, `UntagResource`. **No** `CreateDistribution` or `DeleteDistribution`.
- Read-only insurance, so an update or its rollback cannot fail on a check the docs don't mention: `cloudfront:GetVpcOrigin` and `cloudfront:GetConnectionGroup`, `wafv2:GetWebACL` on the exact web ACL ARN, `acm:DescribeCertificate` on the exact certificate ARN.
- Then the owner runs `npx cdk deploy PortfolioOidcStack --profile personal` and checks the policy has the new statements.

**PR 3 (change A): import only. Owner imports before merging.**
- Add `iac/lib/live-distribution.ts` (`reference/01/live-distribution.ts.txt`): an L1 `CfnDistribution` that copies the live config **field for field** (47 fields checked, 0 mismatches), with `DeletionPolicy`/`UpdateReplacePolicy: Retain` and the logical ID pinned to `PortfolioLiveDistribution`. Do not improve anything in this PR. CloudFront replaces the whole config on every update, so any field left out goes back to its default on the next change: a missing `WebACLId` would detach the WAF.
- Use it in the reuse branch. Keep `fromDistributionAttributes`, the outputs and the `BucketDeployment` as they are, so the template change is one added resource.
- Throw at synth if `existingDistributionId` isn't `E2GV3YO0H8G1TK`, so CI's variables can't point at a different distribution from the one the template models.
- Add `AWS::CloudFront::Distribution` to `allowedResourceTypes` in `iac/test/portfolio-stack.test.ts`; add a test that the template keeps `WebACLId`, the certificate, the OAC, the alias and `Retain`.
- **Owner, on the PR branch, with no other merges to `main` until this PR is merged:**
  1. Build the frontend at that commit.
  2. `npx cdk diff PortfolioStack --profile personal`: only `[+] AWS::CloudFront::Distribution PortfolioLiveDistribution` (plus asset noise).
  3. `npx cdk import PortfolioStack --profile personal --resource-mapping reference/01/import-mapping.json`.
  4. `aws cloudformation detect-stack-resource-drift --stack-name PortfolioStack --logical-resource-id PortfolioLiveDistribution --region ap-south-1 --profile personal`: must be `IN_SYNC`.
  5. Merge. CI's deploy must show no change to the distribution.

**PR 4 (change B): the actual fix (CI deploys).**
- `defaultRootObject: 'index.html'`.
- Replace the error rule with `403 → /404.html` with status **404**, `errorCachingMinTtl: 60`. (Missing keys come back from S3 as 403 because CloudFront has no `s3:ListBucket`.)
- Update `iac/README.md`: the distribution is imported and managed by this stack; list what is still by hand (bucket and its policy, WAF web ACL, DNS records, certificate).
- Before merging: drift check again (`IN_SYNC`) and an offline diff against the deployed template shows only `DefaultRootObject` and `CustomErrorResponses`.

## Done when
- `curl -I https://aditya.weinventify.com/`: 200, `x-cache: Hit` or `Miss` from CloudFront (not `Error`).
- `/nope`: 404 with the 404 page. `/robots.txt`, `/sitemap.xml`, `/favicon.ico`: 200 with the right content types.
- `get-distribution-config` is unchanged apart from `DefaultRootObject` and `CustomErrorResponses`: same WAF, certificate, OAC, alias, cache policy.
- The stack holds `PortfolioLiveDistribution` = `E2GV3YO0H8G1TK`, drift `IN_SYNC`; a normal CI deploy still succeeds.

## Rollback
- PR 1: revert; the files stay in the bucket and are harmless.
- PR 2: redeploy the previous `PortfolioOidcStack`; the site is unaffected.
- PR 3: if the import fails, CloudFormation rolls the import back and the distribution is untouched. If anything goes wrong after it, removing the resource from the template leaves the distribution in place (`Retain`).
- PR 4: revert and let CI redeploy, which restores the old error rule and the empty root object.

## Not in this fix
- `s3:ListBucket` for CloudFront so S3 returns real 404s and WAF blocks stay 403. Possible later; it must come **after** the default root object, or `/` would list the bucket.
- Security headers (review item #2): a `CfnResponseHeadersPolicy` attached to `PortfolioLiveDistribution`, plus `Create/Get/Update/DeleteResponseHeadersPolicy` in the exec policy.
- `Cache-Control` on `index.html` (browsers can show a stale home page after a deploy; old bundles are kept, so nothing breaks).
