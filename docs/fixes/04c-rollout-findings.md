# Fix #4, round 3: findings from the live rollout

**Branch:** `fix/frontend-cdk-exec-policy` (at `547beb4`, pushed as PR #27). Add one commit on top. **Don't push**, and don't run any `cdk deploy` or `cdk bootstrap`. The reviewer (Claude) is running the rollout and will redeploy.

## Where the rollout stands
- Done:
  - `PortfolioOidcStack` is deployed.
  - `CDKToolkitPortfolio` is bootstrapped with the custom template.
  - The BucketDeployment role has `PortfolioCdkResourceBoundary` attached.
- Blocked: the local test deploy of `PortfolioStack` fails at changeset creation, and the stack itself is unchanged. The error:
  > `cdk-portfolio-cfn-exec-role` is not authorized to perform `ssm:GetParameters` on `parameter/cdk-bootstrap/portfolio/version`
- Why it fails: `BootstrapVersion` is an SSM-typed stack parameter, and CloudFormation resolves it **with the stack's service role**. The old admin exec role could read it; `PortfolioCdkExecPolicy` can't.

## 1. Let the exec policy read the bootstrap version parameter
In `iac/lib/portfolio-oidc-stack.ts`, add a statement to `PortfolioCdkExecPolicy`:
- Sid: `ReadPortfolioBootstrapVersion`
- Actions: `ssm:GetParameter`, `ssm:GetParameters`
- Resource: `arn:aws:ssm:${this.region}:${this.account}:parameter/cdk-bootstrap/portfolio/version`. It must be **exactly this one parameter**: no wildcard, and nothing under `hnb659fds`.

Add a test: the statement exists, has exactly that one resource, and that resource contains neither `*` nor `hnb659fds`. Don't change any other statements or tests.

## 2. Docs: the first deploy needs `--no-previous-parameters`
By default, `cdk deploy` reuses each stack parameter's stored value. So `BootstrapVersion` keeps pointing at `/cdk-bootstrap/hnb659fds/version` unless it's refreshed once.

In both `iac/README.md` and `deployment_guide.md`, change the "Test the restricted path locally" step to:

`npx cdk deploy PortfolioStack --profile personal --no-previous-parameters`

Add one sentence: this stores the new `/cdk-bootstrap/portfolio/version` path on the stack, so later CI deploys keep it.

Add a second note: the `personal` profile is the account's root user, and root can't assume roles. So the CLI makes its calls with root credentials, but it still passes `cdk-portfolio-cfn-exec-role` to CloudFormation. The test therefore checks the exec policy, but not the deploy role. The deploy role gets checked on the first CI run after merge.

## Done when
- [ ] `cd iac && npx tsc --noEmit && npm test && npx cdk synth --profile personal -q` all pass.
- [ ] `git diff 547beb4 --stat` shows only:
  - `iac/lib/portfolio-oidc-stack.ts`
  - `iac/test/portfolio-oidc-stack.test.ts`
  - `iac/README.md`
  - `deployment_guide.md`
- [ ] One commit, `fix(iam): let the portfolio exec role read its bootstrap version`. Not pushed.
