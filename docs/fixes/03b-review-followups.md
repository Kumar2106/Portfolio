# Fix #3, review round 1: changes requested

**Branch:** `fix/backend-role-boundary` (commit `768518d`). Add new commits on the same branch. Don't push and don't open a PR.
**Reviewer:** Claude. All checks passed when re-run: `tsc`, `iac` tests (5), `cdk synth`, backend tests (16) and `sam validate --lint`. The boundary, conditions, Denies and rollout docs match the spec. One required change and two smaller ones remain.

## Required: narrow the role and Lambda patterns to the SAM stack only
The backend deploy role's IAM and Lambda statements use `role/portfolio-*` + `role/Portfolio*` and `function:portfolio-*` + `function:Portfolio*`. **`Portfolio*` also matches roles and Lambdas that CDK generates in our other stacks**, and none of them have the boundary:
- `PortfolioStack-CustomCDKBucketDeployment…` (Lambda + role): can write and delete objects in the website bucket and invalidate CloudFront.
- `PortfolioOidcStack-CustomAWSCDKOpenIdConnectProvi…` (Lambda + role): can create, delete and update the GitHub OIDC provider.

The backend role already has `lambda:UpdateFunctionCode` on `function:Portfolio*`, plus `iam:PassRole` on `role/Portfolio*` (for Lambda). So the backend pipeline could replace those functions' code, or pass their unbounded roles to a new function. That lets it rewrite the website, or change the OIDC provider. The boundary doesn't stop this, because these roles don't carry it.

**Change:**
1. In `iac/lib/portfolio-oidc-stack.ts`, put the SAM stack name in one constant, `const samStackName = 'portfolio-contact-api';` (it matches `backend/samconfig.toml` and `deploy-backend.yml`).
2. Set `portfolioRoleResources` to only `arn:aws:iam::${account}:role/${samStackName}-*`.
3. Limit the `LambdaSAMDeployment` statement's resources to only `arn:aws:lambda:*:${account}:function:${samStackName}-*`.
4. Limit the boundary's log-group resources to `/aws/lambda/${samStackName}-*` (and `…:*`).
5. Leave the frontend role as it is.

**Test:** add a case asserting that **no** Allow statement in the backend role's policies has a resource containing `:role/Portfolio`, `:function:Portfolio` or `:role/portfolio-*` / `:function:portfolio-*`. Every IAM-role and Lambda resource must start with `…:role/portfolio-contact-api-` or `…:function:portfolio-contact-api-`.

## Smaller changes
1. **Fail fast when the variable is missing.** In `deploy-backend.yml`, before `sam deploy`, add:
   `[ -n "$LAMBDA_BOUNDARY_ARN" ] || { echo "::error::Repository variable LAMBDA_BOUNDARY_ARN is not set (see iac/README.md, Backend Permissions Boundary Rollout)"; exit 1; }`
   Without it, the deploy fails later with a confusing CloudFormation error about an empty ARN.
2. **Cover the other boundary-conditioned actions in tests.** Extend the existing boundary test so every Allow statement with `iam:AttachRolePolicy`, `iam:DetachRolePolicy`, `iam:DeleteRolePolicy`, `iam:DeleteRole` or `iam:PutRolePermissionsBoundary` also has `iam:PermissionsBoundary`. Add a test that the Deny on `iam:CreatePolicyVersion` / `iam:DeletePolicy` / `iam:SetDefaultPolicyVersion` targets the boundary policy.

## Done when
- [ ] `cd iac && npx tsc --noEmit && npm test` passes, including the new tests.
- [ ] `cd iac && npx cdk synth PortfolioOidcStack` succeeds.
- [ ] `cd backend && npm test && sam validate --lint` pass.
- [ ] `git diff 768518d..HEAD` touches only `iac/lib/portfolio-oidc-stack.ts`, `iac/test/portfolio-oidc-stack.test.ts` and `.github/workflows/deploy-backend.yml`.
