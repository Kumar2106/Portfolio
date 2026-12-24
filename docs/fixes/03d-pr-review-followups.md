# Fix #3, PR #24 review follow-ups (docs only)

**Branch:** `fix/backend-role-boundary` (at `c87a2f1`, matching `origin`). Add **one** new commit on this branch. Don't push and don't open a PR; the reviewer pushes after checking.
**Source:** the CodeRabbit review on PR #24, checked against the code by the reviewer (Claude). PR-Agent found no issues. Make **no code changes**: only the two Markdown files below.

## 1. Local `sam deploy` no longer works without the boundary ARN (confirmed)
`backend/template.yaml` now has a required parameter, `LambdaPermissionsBoundaryArn`, with no default, and `backend/samconfig.toml` doesn't supply it. `backend/README.md` (section "2. Deploy SAM Application", around lines 97–104) still says to run a bare `sam deploy`, and that now fails.

**Change `backend/README.md`, that section only:**
- Keep the parameter required. Don't add a template default, and don't touch `samconfig.toml`.
- Before the deploy commands, add a step that reads the ARN from the OIDC stack output:
  ```bash
  BOUNDARY_ARN=$(aws cloudformation describe-stacks --stack-name PortfolioOidcStack \
    --query "Stacks[0].Outputs[?OutputKey=='LambdaBoundaryArn'].OutputValue" --output text --profile personal)
  ```
- Change the non-guided command to:
  ```bash
  sam deploy --parameter-overrides LambdaPermissionsBoundaryArn="$BOUNDARY_ARN"
  ```
- Add one sentence for `sam deploy --guided`: it will prompt for `LambdaPermissionsBoundaryArn`; paste the `LambdaBoundaryArn` output there.
- Add one sentence: CI gets the same value from the repo variable `LAMBDA_BOUNDARY_ARN`.

## 2. The first deploy may fail on an existing role (plausible, so make it safe)
The existing contact Lambda role has no boundary yet. After the OIDC stack is deployed, every role-policy action the backend role takes requires the role to already carry the boundary. Only `PutRolePermissionsBoundary` is allowed while it doesn't. If CloudFormation re-applies the role's inline or managed policies *before* attaching the boundary on that first update, the deploy fails. The code doesn't settle the order CloudFormation uses, so the rollout attaches the boundary by hand first.

**Change the rollout steps in both `iac/README.md` and `deployment_guide.md`** (the "Backend Permissions Boundary Rollout" section in each). Insert a new step between "Set the GitHub repository variable" and "Merge/deploy the backend pipeline":

> **One-time: attach the boundary to the existing contact Lambda role yourself**, with your own admin profile (not the CI role). This makes the first pipeline deploy start from a role that already has the boundary:
> ```bash
> ROLE_NAME=$(aws cloudformation describe-stack-resources --stack-name portfolio-contact-api \
>   --logical-resource-id ContactFunctionRole --query "StackResources[0].PhysicalResourceId" --output text --profile personal)
> aws iam put-role-permissions-boundary --role-name "$ROLE_NAME" --permissions-boundary "$BOUNDARY_ARN" --profile personal
> ```
> (`BOUNDARY_ARN` comes from the `LambdaBoundaryArn` output, as in the step above.) Then check that the contact form still sends, **before** merging. That confirms the boundary still allows everything the function needs (logs + SES).

Renumber the steps that follow. Keep the final verification step.

## Done when
- [ ] `git diff c87a2f1..HEAD --stat` shows only `backend/README.md`, `iac/README.md` and `deployment_guide.md`.
- [ ] The three Markdown files render properly: code fences are closed and the numbered lists are in order.
- [ ] `cd iac && npm test` and `cd backend && npm test` still pass. Nothing in the code changed, so this is just a sanity check.
