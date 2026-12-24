# Fix #3, review round 2: one more change requested

**Branch:** `fix/backend-role-boundary` (now at `efaf388`). Add a new commit on the same branch. Don't push and don't open a PR.
**Reviewer:** Claude. Every round-1 item is done correctly. When re-run: `tsc` OK, `iac` tests 7/7, `cdk synth` OK, backend tests 16/16, `sam validate --lint` OK.

Round 1 should have covered this too. The reviewer missed it then. The backend role still has two **non-IAM** statements that reach outside the SAM stack. Same principle as round 1: the backend pipeline should only touch `portfolio-contact-api` and SAM's own packaging bucket.

## 1. CloudFormation: the backend role can update or delete the other stacks
Statement `CloudFormationBackendDeployStatus` allows `CreateStack`, `UpdateStack`, `DeleteStack`, `CreateChangeSet` and `ExecuteChangeSet` on `stack/portfolio-*/*` **and `stack/Portfolio*/*`**. So the backend pipeline can:
- delete `PortfolioStack` (the website) or `PortfolioOidcStack` (both deploy roles and the OIDC provider);
- update those stacks. CDK deploys them with its CloudFormation execution role (admin by default), and CloudFormation reuses a stack's existing role on update. That could let the backend role rewrite its own permissions through `PortfolioOidcStack`.

**Change:** set the resources to exactly:
- `arn:aws:cloudformation:*:${account}:stack/${samStackName}/*`
- `arn:aws:cloudformation:*:${account}:stack/aws-sam-cli-managed-default/*`
- `arn:aws:cloudformation:*:${account}:changeSet/*/*` (keep it; change-set actions are authorized against the stack as well)
- `arn:aws:cloudformation:*:aws:transform/*` (keep it)

Remove `stack/portfolio-*/*` and `stack/Portfolio*/*`. Move `samStackName` up so it's defined before this statement.

## 2. S3: the backend role can rewrite or open up the website bucket
Statement `SAMManagedS3Packaging` allows `PutObject`, `DeleteObject`, **`PutBucketPolicy`**, **`PutBucketPublicAccessBlock`** and more on `arn:aws:s3:::*portfolio*` and `*portfolio*/*`. The live website bucket is `kumar-aditya-portfolio`, so the backend pipeline could replace or delete the site's files, or make the bucket public. `sam deploy --resolve-s3` only needs SAM's managed bucket.

**Change:** remove `arn:aws:s3:::*portfolio*` and `arn:aws:s3:::*portfolio*/*` from this statement, keeping only `aws-sam-cli-managed-*` and `aws-sam-cli-managed-*/*`. Keep the `aws:ResourceAccount` condition. Leave the frontend role's S3 statements alone, because that role deploys the site.

## 3. Test
Extend the scoping test, or add one, so that across **all** Allow statements on the backend role:
- no resource contains `:stack/Portfolio` or `:stack/portfolio-*`. CloudFormation stack resources must be `…:stack/portfolio-contact-api/*` or `…:stack/aws-sam-cli-managed-default/*`.
- no S3 resource contains `portfolio`.

## Done when
- [ ] `cd iac && npx tsc --noEmit && npm test` passes, including the new assertions.
- [ ] `cd iac && npx cdk synth PortfolioOidcStack` succeeds.
- [ ] `cd backend && npm test && sam validate --lint` pass.
- [ ] `git diff efaf388..HEAD` touches only `iac/lib/portfolio-oidc-stack.ts` and `iac/test/portfolio-oidc-stack.test.ts`.
