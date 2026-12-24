# Fix #3: stop the backend deploy role from granting itself admin

**From:** `docs/reviews/2026-12-20-codebase-review.md` item #3.
**Implementer:** Antigravity. **Reviewer:** Claude.
**Branch:** `fix/backend-role-boundary`, opened as a PR to `main`. Don't merge it. Change nothing outside the files listed below.

## The problem
`GitHubActionsPortfolioBackendDeployRole` (in `iac/lib/portfolio-oidc-stack.ts`, statement `IAMRoleManagementSAMDeployment`) has `iam:CreateRole`, `iam:PutRolePolicy` and `iam:PassRole` on `role/portfolio-*` and `role/Portfolio*` with **no conditions**. A workflow on `main` could create `portfolio-anything` with an inline `"Action": "*"` policy, pass it to a `portfolio-*` Lambda, and act as admin. `AttachRolePolicy` is already restricted to the two Lambda managed policies. `PutRolePolicy` is not.

## The fix: a permissions boundary
Any role this deploy role creates or changes must carry a boundary that caps what the role can ever do.

### 1. `iac/lib/portfolio-oidc-stack.ts`
1. Add an `iam.ManagedPolicy` named **`PortfolioLambdaBoundary`** (set `managedPolicyName` explicitly so the ARN is predictable). Give it only these allows:
   - `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on `arn:aws:logs:*:${account}:log-group:/aws/lambda/portfolio-*` and `...:log-group:/aws/lambda/portfolio-*:*`
   - `ses:SendEmail` on `arn:aws:ses:*:${account}:identity/*`
   - Include nothing else: no `iam:*`, `sts:*` or `*`.
2. In the statements that manage `role/portfolio-*` and `role/Portfolio*`:
   - Split `iam:GetRole`, `iam:GetRolePolicy`, `iam:ListRolePolicies`, `iam:ListAttachedRolePolicies`, `iam:TagRole` and `iam:UntagRole` into their own statement **without** a condition.
   - Put `iam:CreateRole`, `iam:PutRolePolicy`, `iam:DeleteRolePolicy`, `iam:AttachRolePolicy`, `iam:DetachRolePolicy` and `iam:PutRolePermissionsBoundary` in statements with the condition `StringEquals: { 'iam:PermissionsBoundary': <boundary ARN> }`.
   - Keep the existing `iam:PolicyARN` condition on Attach and Detach. A statement can carry both conditions.
   - Make `iam:DeleteRole` its own statement with the same boundary condition.
3. Give `iam:PassRole` its own statement on the same role resources, with `StringEquals: { 'iam:PassedToService': 'lambda.amazonaws.com' }`.
4. Add an explicit **Deny** of `iam:DeleteRolePermissionsBoundary` on `*`, and a **Deny** of `iam:CreatePolicyVersion`, `iam:DeletePolicy` and `iam:SetDefaultPolicyVersion` on the boundary policy's ARN. This stops the deploy role from removing or rewriting its own cap.
5. Add a `CfnOutput` `LambdaBoundaryArn`.
6. Leave the frontend role alone. That's fix #4.

### 2. `backend/template.yaml`
- Add the parameter `LambdaPermissionsBoundaryArn` (Type String, no default).
- Under `Globals.Function`, add `PermissionsBoundary: !Ref LambdaPermissionsBoundaryArn`.

### 3. `.github/workflows/deploy-backend.yml`
- In the `sam deploy` `--parameter-overrides`, add `LambdaPermissionsBoundaryArn="arn:aws:iam::${{ steps.<id>.outputs.account }}:policy/PortfolioLambdaBoundary"`. Get the account from `aws sts get-caller-identity --query Account --output text` in an earlier step, or read it from a repo variable `LAMBDA_BOUNDARY_ARN`. **Use the repo variable.** It's simpler, and the owner will set it.
- Pass it through `env:` to the step, not inline `${{ }}` in `run:`. That's the same template-injection rule the repo already follows.

### 4. Tests: create `iac/test/portfolio-oidc-stack.test.ts`
`iac/` has no tests. Add Jest **or** Vitest (match `backend/`, so **Vitest**) plus `aws-cdk-lib/assertions`, and add `"test": "vitest run"` to `iac/package.json`. Assert on the synthesized `PortfolioOidcStack`:
- Every Allow statement with `iam:CreateRole` or `iam:PutRolePolicy` has the `iam:PermissionsBoundary` condition set to the boundary ARN.
- `iam:PassRole` has `iam:PassedToService = lambda.amazonaws.com`.
- The boundary policy contains no `iam:*`, `sts:*` or `"*"` action.
- The Deny on `iam:DeleteRolePermissionsBoundary` exists.

### 5. Docs
In `iac/README.md` and `deployment_guide.md`, add the rollout steps below and one sentence on why the boundary exists.

## Rollout order (write it into the PR description; the owner runs step 1)
1. The owner deploys the OIDC stack locally: `cd iac && npx cdk deploy PortfolioOidcStack --profile personal`. This creates the boundary, and the new conditions take effect.
2. The owner sets the repo variable `LAMBDA_BOUNDARY_ARN` from the stack output.
3. Merge. The backend pipeline runs `sam deploy`, which attaches the boundary to the existing function role using the newly allowed `PutRolePermissionsBoundary`.
4. Check it: `aws iam get-role --role-name <ContactFunctionRole> --query Role.PermissionsBoundary` shows the ARN, and the contact form still sends.

## Done when
- [ ] `cd iac && npx tsc --noEmit && npm test` passes.
- [ ] `cd iac && npx cdk synth PortfolioOidcStack` succeeds.
- [ ] `cd backend && sam validate --lint` passes (if `sam` is installed; otherwise say so in the PR).
- [ ] `cd backend && npm test` still passes.
- [ ] The PR description contains the rollout order and the output of `npx cdk diff PortfolioOidcStack`, if it was possible to run.
