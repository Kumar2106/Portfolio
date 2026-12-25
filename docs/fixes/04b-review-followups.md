# Fix #4, round 2: review follow-ups

**Branch:** `fix/frontend-cdk-exec-policy` (currently at `019f5f4`). Add new commit(s) on top. **Don't push**, and don't run `cdk bootstrap` or `cdk deploy`.

The reviewer (Claude) checked round 1:
- `tsc` passes, tests 17/17, and `synth` passes.
- The frontend role now has only `CDKBootstrapRoleAssumption` and `SSMBootstrapLookup`.
- `PortfolioStack` uses `/cdk-bootstrap/portfolio/version`.
- The BucketDeployment role gets the boundary.
- `PortfolioOidcStack` stays on `hnb659fds`.

The code matches the spec. **But the spec missed one hole. That's item 1, and it's a blocker.**

## 1. BLOCKER: the new deploy role can still reach admin through other projects' stacks
The default bootstrap template (`npx cdk bootstrap --show-template`) gives `cdk-<qualifier>-deploy-role` CloudFormation actions on `Resource: "*"`, in three statements:
- `DeployPermissions`: `cloudformation:CreateChangeSet`, `DeleteChangeSet`, `ExecuteChangeSet`, `CreateStack`, `UpdateStack`, `RollbackStack`, `ContinueUpdateRollback`
- `CliPermissions`: `cloudformation:DeleteStack`, `UpdateTerminationProtection`, plus `sts:GetCallerIdentity`
- `Refactor`: `cloudformation:CreateStackRefactor`, `ExecuteStackRefactor`

The account has other stacks whose CloudFormation service role is the admin `cdk-hnb659fds-cfn-exec-role`: DesiTongue-*, MithilaVirasat-OidcStack and mithila-virasat-backend-prod. When an update or change set doesn't pass a `RoleARN`, CloudFormation **reuses the stack's existing service role**, so the caller doesn't need `iam:PassRole` for it. That means `cdk-portfolio-deploy-role` could update or delete those stacks and run as admin. The frontend role can assume that deploy role, so we'd be back where we started.

**Fix: bootstrap with a custom template that's kept in the repo.**
- Create `iac/bootstrap/portfolio-bootstrap.yaml`. Generate it with `npx cdk bootstrap --show-template > iac/bootstrap/portfolio-bootstrap.yaml`. This only prints the template; it deploys nothing.
- In that file, change **only** these three statements in `DeploymentActionRole`:
  - `DeployPermissions`: replace `Resource: "*"` with:
    ```yaml
    Resource:
      - Fn::Sub: arn:${AWS::Partition}:cloudformation:${AWS::Region}:${AWS::AccountId}:stack/PortfolioStack/*
      - Fn::Sub: arn:${AWS::Partition}:cloudformation:${AWS::Region}:${AWS::AccountId}:changeSet/*/*
    ```
  - `CliPermissions`: split it in two. `sts:GetCallerIdentity` stays on `"*"`. `cloudformation:DeleteStack` and `cloudformation:UpdateTerminationProtection` go on the `stack/PortfolioStack/*` ARN only.
  - `Refactor`: delete the statement. PortfolioStack doesn't use stack refactoring.
- Add a comment at the top of the file. It should say that the file is generated from `cdk bootstrap --show-template` (include the CDK CLI version), explain what was changed and why, and say that the template must be regenerated and re-edited when the CDK bootstrap version is upgraded.
- Update the bootstrap command in both `iac/README.md` and `deployment_guide.md` to add `--template bootstrap/portfolio-bootstrap.yaml`. Run it from `iac/`.
- **Test:** add `iac/test/portfolio-bootstrap.test.ts`. Parse the YAML with the `yaml` package, as a devDependency; CloudFormation's long-form intrinsics (`Fn::Sub`) parse as plain maps. Assert that in `DeploymentActionRole`:
  - no statement with a `cloudformation:` write action (anything not starting with `Describe`, `Get` or `List`) has `Resource: "*"`
  - every `cloudformation:` write resource contains `stack/PortfolioStack/` or `changeSet/`
  - the `Refactor` statement is gone

## 2. Add the IAM list permissions CloudFormation needs to delete a role
In `PortfolioCdkExecPolicy`, add `iam:ListRolePolicies` and `iam:ListAttachedRolePolicies` to `PortfolioStackIAMReadAndTag`, on the same `role/PortfolioStack-*` resource. CloudFormation calls them when it replaces or deletes a role. They're read-only. Update the tests if needed.

## 3. Don't hard-code the bucket and distribution twice
In `portfolio-oidc-stack.ts`, remove the fallbacks `|| 'kumar-aditya-portfolio'` and `|| 'E2GV3YO0H8G1TK'`, along with the `@default` doc comments that mention them. `cdk.json` already sets `bucketName` and `distributionId` in its context. If neither the prop nor the context provides a value, `throw new Error(...)` with a clear message, the same way `bin/portfolio-infra.ts` handles missing overrides.

## 4. Rollout: add a local test deploy before merging
In both docs, after the "attach the boundary to the BucketDeployment role" step and **before** "Merge", add this step:

> **Test the restricted path locally:** `cd iac && npx cdk deploy PortfolioStack --profile personal`. The CLI assumes `cdk-portfolio-deploy-role`, so CloudFormation runs with `PortfolioCdkExecPolicy` exactly as CI will. If it fails with AccessDenied, the stack rolls back on its own. Add the missing action to `PortfolioCdkExecPolicy`, redeploy `PortfolioOidcStack`, and retry. Merge only after this succeeds.

Also add a note: always pass `--profile personal` to `cdk synth`/`deploy`. Without it, the CLI picks up the machine's default AWS account, and the synthesized ARNs point at the wrong account.

## Done when
- [ ] `cd iac && npx tsc --noEmit && npm test && npx cdk synth --profile personal -q` all pass, with the new bootstrap test included.
- [ ] `git diff 019f5f4 --stat` shows only:
  - `iac/bootstrap/portfolio-bootstrap.yaml`
  - `iac/lib/portfolio-oidc-stack.ts`
  - `iac/test/*`
  - `iac/package.json` and `iac/package-lock.json` (for `yaml`)
  - `iac/README.md`
  - `deployment_guide.md`
- [ ] In `portfolio-bootstrap.yaml`, `git diff --no-index` against a fresh `--show-template` output shows only the three statement changes and the header comment.
- [ ] New commit(s) use `fix(iam): …` messages. Nothing is pushed.
