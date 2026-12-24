# Fix #4: the frontend deploy role effectively runs as admin

**Branch:** create `fix/frontend-cdk-exec-policy` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #4 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problem (verified live, account 891377078590, ap-south-1)
- `GitHubActionsPortfolioFrontendDeployRole` can `sts:AssumeRole` into `cdk-*-deploy-role-*`. `cdk deploy` then runs CloudFormation as `cdk-hnb659fds-cfn-exec-role-…`, which has **AdministratorAccess**. Anyone who can change `iac/` on `main` can therefore create any resource in the account. The S3 and CloudFront scoping on the frontend role limits nothing.
- **The default bootstrap (`CDKToolkit`, qualifier `hnb659fds`) is shared** with other projects in this account (DesiTongue-*, MithilaVirasat-OidcStack). **Don't re-bootstrap it or change it in any way.** It would break those projects.
- With the current context, `PortfolioStack` only creates the `BucketDeployment` resources:
  - `AWS::IAM::Role` (named `PortfolioStack-CustomCDKBucketDeployment…`) and `AWS::IAM::Policy`
  - `AWS::Lambda::Function` (named `PortfolioStack-CustomCDKBucketDeployment…`)
  - `AWS::Lambda::LayerVersion`, named **`DeployFrontendAssetsAwsCliLayer…`**. Note there's no stack prefix.
  - `Custom::CDKBucketDeployment`, and the CDK metadata.

  The bucket (`kumar-aditya-portfolio`) and the distribution (`E2GV3YO0H8G1TK`) are imported, not created.

## The fix: a separate, least-privilege bootstrap just for Portfolio
### 1. `iac/lib/portfolio-oidc-stack.ts`: add two managed policies
**a) `PortfolioCdkResourceBoundary`** (`managedPolicyName` exactly that). It's the permissions boundary for every role `PortfolioStack` creates, and it allows only:
- `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on `log-group:/aws/lambda/PortfolioStack-*` and `…:*`
- `s3:GetObject`, `s3:ListBucket`, `s3:GetBucketLocation` on `cdk-portfolio-assets-${account}-*` and `/*`
- `s3:GetObject`, `s3:ListBucket`, `s3:GetBucketLocation`, `s3:PutObject`, `s3:DeleteObject` on the site bucket `arn:aws:s3:::kumar-aditya-portfolio` and `/*`. Take the bucket name from the same context value (`bucketName`) the app already uses, and pass it in as a prop. Don't hard-code it twice.
- `cloudfront:CreateInvalidation`, `cloudfront:GetInvalidation` on `distribution/<distributionId>`, from context `distributionId` passed as a prop.

**b) `PortfolioCdkExecPolicy`** (`managedPolicyName` exactly that). This becomes the CloudFormation execution policy of the new bootstrap. Allow only:
- **IAM, all on `role/PortfolioStack-*`:**
  - `iam:GetRole`, `iam:GetRolePolicy`, `iam:TagRole`, `iam:UntagRole`, with no condition.
  - `iam:CreateRole`, `iam:DeleteRole`, `iam:PutRolePolicy`, `iam:DeleteRolePolicy`, `iam:AttachRolePolicy`, `iam:DetachRolePolicy` and `iam:PutRolePermissionsBoundary`, with the condition `StringEquals iam:PermissionsBoundary = <PortfolioCdkResourceBoundary ARN>`.
  - `iam:PassRole`, with the condition `iam:PassedToService = lambda.amazonaws.com`.
- **Lambda functions:** `lambda:CreateFunction`, `DeleteFunction`, `GetFunction`, `GetFunctionConfiguration`, `UpdateFunctionCode`, `UpdateFunctionConfiguration`, `TagResource`, `UntagResource`, `ListTags` and `InvokeFunction`, on `function:PortfolioStack-*`. CloudFormation invokes the custom resource's function, which is why `InvokeFunction` is there.
- **Lambda layers:** `lambda:PublishLayerVersion`, `DeleteLayerVersion` and `GetLayerVersion`, on `layer:DeployFrontendAssetsAwsCliLayer*` and `layer:DeployFrontendAssetsAwsCliLayer*:*`.
- **S3:** `s3:GetObject` on `cdk-portfolio-assets-${account}-*/*`. Lambda reads the function code with the caller's credentials.
- **Deny:**
  - `iam:DeleteRolePermissionsBoundary` on `*`
  - `iam:CreatePolicyVersion`, `iam:DeletePolicy` and `iam:SetDefaultPolicyVersion` on both new policies

  This mirrors fix #3.
- Add both ARNs as stack outputs: `CdkExecPolicyArn` and `CdkResourceBoundaryArn`.

### 2. `iac/lib/portfolio-oidc-stack.ts`: shrink the frontend role
CDK does its work through the bootstrap roles, so the frontend role only needs to reach them:
- `CDKBootstrapRoleAssumption`: resources `cdk-portfolio-deploy-role-${account}-*`, `cdk-portfolio-file-publishing-role-${account}-*` and `cdk-portfolio-lookup-role-${account}-*`. **No `cdk-*`** anywhere.
- `SSMBootstrapLookup`: limit it to `parameter/cdk-bootstrap/portfolio/*`.
- **Delete** `CloudFormationFrontendDeployStatus`, `S3FrontendBucketCreation`, `S3FrontendAssetDeployment` and `CloudFrontInvalidation`. The workflow never calls CloudFormation, S3 or CloudFront directly. Check `.github/workflows/deploy.yml` to confirm; if any step does, stop and tell me rather than keeping a broad statement.

### 3. `PortfolioStack`: use the new qualifier and the boundary
- In `iac/bin/*.ts`, give **only `PortfolioStack`** `synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' })`. `PortfolioOidcStack` stays on the default bootstrap, because it's deployed locally by an admin.
- In `iac/lib/portfolio-stack.ts`, add `iam.PermissionsBoundary.of(this).apply(iam.ManagedPolicy.fromManagedPolicyName(this, 'ResourceBoundary', 'PortfolioCdkResourceBoundary'))`.

### 4. Tests (`iac/test/`)
- **PortfolioOidcStack:**
  - The frontend role's statements are exactly `CDKBootstrapRoleAssumption` and `SSMBootstrapLookup`.
  - No frontend resource contains `cdk-*` or `hnb659fds`.
  - Every `iam:*` write action in `PortfolioCdkExecPolicy` except Get/Tag/Untag/PassRole carries the boundary condition.
  - PassRole is limited to Lambda.
  - Neither new policy contains `*`, `iam:*`, `sts:*`, `s3:*`, `lambda:*` or `cloudformation:*` actions.
  - Both Deny statements exist.
  - The fix #3 tests still pass unchanged.
- **New `portfolio-stack.test.ts`:**
  - The template's `BootstrapVersion` parameter default is `/cdk-bootstrap/portfolio/version`.
  - Every `AWS::IAM::Role` has a `PermissionsBoundary`.
  - Every resource type is in the list from "The problem" above, so if someone adds a new resource type, the test fails and prompts an exec-policy update.

### 5. Docs: `iac/README.md` and `deployment_guide.md`
Add a section, "Frontend CDK bootstrap (qualifier `portfolio`)", with this rollout. **Order matters:**
1. Deploy the OIDC stack locally: `cd iac && npx cdk deploy PortfolioOidcStack --profile personal`. From this point until step 4, the frontend pipeline on `main` can't deploy. The live site isn't affected.
2. Bootstrap once:
   `npx cdk bootstrap aws://891377078590/ap-south-1 --qualifier portfolio --toolkit-stack-name CDKToolkitPortfolio --cloudformation-execution-policies "${CDK_EXEC_POLICY_ARN:?set it from the CdkExecPolicyArn stack output}" --profile personal`
   (`CDK_EXEC_POLICY_ARN` comes from the `CdkExecPolicyArn` output.)
3. One-time: attach the boundary to the existing BucketDeployment role (the same chicken-and-egg problem as fix #3). Use `aws cloudformation describe-stack-resources --stack-name PortfolioStack` to find the `AWS::IAM::Role`, then `aws iam put-role-permissions-boundary` with `CdkResourceBoundaryArn`.
4. Merge. The frontend pipeline now deploys through `cdk-portfolio-*` roles.
5. Verify:
   - The pipeline run is green.
   - `aws iam list-attached-role-policies --role-name cdk-portfolio-cfn-exec-role-891377078590-ap-south-1` shows only `PortfolioCdkExecPolicy`.
   - The site still loads.

Also note: if the stack later creates new resource types (for example, once CDK owns the distribution in review item #1), `PortfolioCdkExecPolicy` must be extended in the same PR.

## Out of scope
- Don't touch the default `CDKToolkit` bootstrap or any `hnb659fds` role.
- No backend changes.
- No changes to the CloudFront distribution or bucket.

## Done when
- [ ] `cd iac && npx tsc --noEmit` passes.
- [ ] `npm test` passes, with the new tests included.
- [ ] `npx cdk synth` passes for both stacks.
- [ ] `cdk.out/PortfolioStack.template.json` refers to `cdk-portfolio-*` roles and `/cdk-bootstrap/portfolio/version`. `cdk.out/PortfolioOidcStack.template.json` still uses `hnb659fds`.
- [ ] `git diff main --stat` shows only:
  - `iac/lib/*`
  - `iac/bin/*`
  - `iac/test/*`
  - `iac/README.md`
  - `deployment_guide.md`
- [ ] One commit, or a few logical ones, using `fix(iam): …` messages. Not pushed.
