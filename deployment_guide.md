# Complete AWS S3, CloudFront & CDK Deployment Guide

This guide walks you through building your portfolio application and hosting it securely under your custom domain **`aditya.weinventify.com`** using **AWS CDK v2**, **AWS S3 (Private Origin)**, and **AWS CloudFront (CDN with Origin Access Control)** with **SSL/HTTPS**.

---

## 🏗️ Architecture Overview

```mermaid
graph LR
    User[Browser Client] -- HTTPS --> CF[AWS CloudFront CDN]
    CF -- Origin Access Control (OAC) --> S3[Private S3 Bucket]
    ACM[AWS Certificate Manager] -- SSL Cert --> CF
    DNS[Route 53 DNS] -- Alias A/AAAA --> CF
```

Key Architectural Principles:
- **Private S3 Origin**: Direct public access is blocked via `BlockPublicAccess.BLOCK_ALL` and SSL is strictly enforced.
- **Origin Access Control (OAC)**: CloudFront authenticates with S3 using AWS SigV4 via OAC (replacing legacy OAI).
- **Error Pages**: the live site serves `index.html` at `/` and returns `404.html` with status 404 for any missing path (it is a single page with `#anchor` navigation, so there are no deep links). A stack that creates its own distribution instead rewrites 403 and 404 to `/index.html` with HTTP 200.

---

## 📁 Repository Structure

```
Portfolio/
├── frontend/             # Angular 22 Single Page Application
│   ├── src/              # Application source code
│   └── package.json      # Frontend build and test scripts
├── backend/              # Contact API (AWS SAM)
├── iac/                  # AWS CDK v2 Infrastructure Package
│   ├── bin/              # CDK App entry point
│   ├── lib/              # PortfolioStack construct definition
│   └── package.json      # CDK dependencies & scripts
├── e2e/                  # Playwright smoke test
├── .github/workflows/    # GitHub Actions CI/CD workflows
└── README.md
```

---

## Part 1: Deploy from your machine

Deploys normally happen in CI (Part 2). This is the one local path, for when CI can't run. Run it from an up-to-date, clean `main`: it publishes whatever you have built.

```bash
cd frontend
npm ci
npm run build

cd ../iac
npm ci
npx cdk diff PortfolioStack --profile personal   # check what would change
npx cdk deploy PortfolioStack --profile personal

# The check CI runs after deploying (uses your installed Chrome; no email is sent)
cd ../e2e
npm ci
BASE_URL=https://aditya.weinventify.com PW_CHANNEL=chrome npm test
```

The domain and the existing bucket and distribution come from the context in `iac/cdk.json`, so no flags are needed. Always name the stack: the app also has `PortfolioOidcStack`.

> [!IMPORTANT]
> Build the frontend first. Without `frontend/dist/portfolio-app/browser`, the deploy leaves out the step that uploads the site.

---

## Part 2: Automated CI/CD Pipeline with GitHub Actions (OIDC)

Deployments are automated through **GitHub Actions** using **AWS OpenID Connect (OIDC)** authentication (zero long-lived credentials stored in GitHub). Frontend and backend deploy with **separate, least-privilege IAM roles**.

### Step 1: Provision the OIDC Provider & Deploy Roles via AWS CDK

`PortfolioOidcStack` creates the GitHub OIDC identity provider and two roles that only workflows running on `main` of this repository can assume:

| Role | Used by | Scope |
| --- | --- | --- |
| `GitHubActionsPortfolioFrontendDeployRole` | `deploy.yml` | Only assuming the `cdk-portfolio-*` deploy, file-publishing and lookup roles, and reading the bootstrap version from SSM. Those roles and `PortfolioCdkExecPolicy` do the rest |
| `GitHubActionsPortfolioBackendDeployRole` | `deploy-backend.yml` | The `portfolio-contact-api` stack and its Lambda, execution role, alarms and SNS topic, plus API Gateway and the SAM packaging bucket |

```bash
cd iac
npx cdk deploy PortfolioOidcStack --profile personal
```

If the GitHub OIDC provider was created **outside** this stack, add `-c existingOidcProvider=true`. Never add it once the stack has created the provider: the deploy would delete the provider, and both pipelines would lose access to AWS.

The exact IAM policies live in [`iac/lib/portfolio-oidc-stack.ts`](iac/lib/portfolio-oidc-stack.ts), which is the single source of truth.

### Step 2: Configure GitHub Secrets & Variables

Add these in GitHub (`Settings` -> `Secrets and variables` -> `Actions`).

**Secrets**
- `AWS_FRONTEND_ROLE_ARN`: the `FrontendRoleArn` stack output
- `AWS_BACKEND_ROLE_ARN`: the `BackendRoleArn` stack output
- `CONTACT_RECIPIENT_EMAIL`: inbox for contact form messages; the backend deploy stops without it
- `AWS_REGION` (optional): defaults to `ap-south-1`
- `CONTACT_SENDER_EMAIL` (optional): sender on a verified SES domain, defaults to `no-reply@aditya.weinventify.com`

**Variables**
- `LAMBDA_BOUNDARY_ARN`: the `LambdaBoundaryArn` stack output; the backend deploy stops without it

Optional, overrides the `cdk.json` default:
- `DOMAIN_NAME`: custom domain, e.g. `aditya.weinventify.com`

Leave `DISTRIBUTION_ID`, `BUCKET_NAME` and `DISTRIBUTION_DOMAIN_NAME` unset: the live distribution is modelled in `iac/lib/live-distribution.ts`, and any other one stops the deploy. `CERTIFICATE_ARN` and `HOSTED_ZONE_ID` do nothing while `cdk.json` names that distribution.

#### Backend Permissions Boundary Rollout
`PortfolioOidcStack` enforces a permissions boundary (`PortfolioLambdaBoundary`) on any Lambda execution role managed by `GitHubActionsPortfolioBackendDeployRole` so the deploy role cannot escalate privileges by granting admin permissions to a Lambda function.

Rollout order:
1. Deploy the OIDC stack locally (`cd iac && npx cdk deploy PortfolioOidcStack --profile personal`) so the boundary policy and new IAM conditions take effect.
2. Set the GitHub repository variable `LAMBDA_BOUNDARY_ARN` from the `LambdaBoundaryArn` stack output.
3. **One-time: attach the boundary to the existing contact Lambda role yourself**, with your own admin profile (not the CI role). This makes the first pipeline deploy start from a role that already has the boundary:
   ```bash
   ROLE_NAME=$(aws cloudformation describe-stack-resources --stack-name portfolio-contact-api \
     --logical-resource-id ContactFunctionRole --query "StackResources[0].PhysicalResourceId" --output text --profile personal)
   aws iam put-role-permissions-boundary --role-name "$ROLE_NAME" --permissions-boundary "$BOUNDARY_ARN" --profile personal
   ```
   (`BOUNDARY_ARN` comes from the `LambdaBoundaryArn` output, as in the step above.) Then check that the contact form still sends, **before** merging. That confirms the boundary still allows everything the function needs (logs + SES).
4. Merge/deploy the backend pipeline (`sam deploy`), which attaches the boundary to the existing Lambda execution role via `PutRolePermissionsBoundary`.
5. Verify with `aws iam get-role --role-name <ContactFunctionRole> --query Role.PermissionsBoundary` and confirm the contact form still sends.

#### Frontend CDK bootstrap (qualifier `portfolio`)
`PortfolioStack` uses a dedicated CDK bootstrap qualifier (`portfolio`) with a least-privilege execution policy (`PortfolioCdkExecPolicy`) and resource permissions boundary (`PortfolioCdkResourceBoundary`) instead of the shared default `hnb659fds` bootstrap.

Rollout order (run from `iac/`, and always pass `--profile personal` to `cdk synth`/`deploy` so the CLI uses the right AWS account):
1. Deploy the OIDC stack locally (`cd iac && npx cdk deploy PortfolioOidcStack --profile personal`). From this point until step 5, the frontend pipeline on `main` cannot deploy; the live site is unaffected.
2. Bootstrap once from `iac/` using the restricted bootstrap template:
   ```bash
   npx cdk bootstrap aws://891377078590/ap-south-1 --qualifier portfolio --toolkit-stack-name CDKToolkitPortfolio --template bootstrap/portfolio-bootstrap.yaml --cloudformation-execution-policies "${CDK_EXEC_POLICY_ARN:?set it from the CdkExecPolicyArn stack output}" --profile personal
   ```
   (`CDK_EXEC_POLICY_ARN` comes from the `CdkExecPolicyArn` stack output. The `:?` stops the command if it is unset or empty.)
3. One-time: attach `CdkResourceBoundaryArn` to the existing `BucketDeployment` role. Use `aws cloudformation describe-stack-resources --stack-name PortfolioStack` to find the `AWS::IAM::Role` physical ID, then run `aws iam put-role-permissions-boundary --role-name "$ROLE_NAME" --permissions-boundary "$CDK_RESOURCE_BOUNDARY_ARN" --profile personal`.
4. **Test the restricted path locally:** `cd iac && npx cdk deploy PortfolioStack --profile personal --no-previous-parameters`. This stores the new `/cdk-bootstrap/portfolio/version` path on the stack, so later CI deploys keep it.
   > [!NOTE]
   > The `personal` profile uses the account's root user, and root cannot assume roles. So the CLI makes its calls with root credentials, but it still passes `cdk-portfolio-cfn-exec-role` to CloudFormation. This test therefore verifies `PortfolioCdkExecPolicy`, while `cdk-portfolio-deploy-role` is verified on the first CI run after merge.
   If it fails with `AccessDenied`, the stack rolls back on its own; add the missing action to `PortfolioCdkExecPolicy`, redeploy `PortfolioOidcStack`, and retry. Merge only after this succeeds.
5. Merge. The frontend pipeline now deploys through `cdk-portfolio-*` roles.
6. Verify:
   - The pipeline run is green.
   - `aws iam list-attached-role-policies --role-name cdk-portfolio-cfn-exec-role-891377078590-ap-south-1` shows only `PortfolioCdkExecPolicy`.
   - The site still loads.

> [!NOTE]
> If `PortfolioStack` later creates new resource types or changes ones the policy doesn't cover, extend `PortfolioCdkExecPolicy` in the same PR and deploy `PortfolioOidcStack` by hand **before** merging. No workflow deploys that stack. CDK already manages the live CloudFront distribution (see [`iac/README.md`](iac/README.md)).

### Step 3: Automatic Deployment

On pull requests to `main` that touch `frontend/**`, `iac/**`, `e2e/**`, `backend/src/contact-rules.ts` or the workflow file, `.github/workflows/deploy.yml` runs the frontend lint, format check and tests, builds the bundle, smoke tests it, and synthesizes the CDK app. On push to `main` (or `workflow_dispatch`) it then:
1. Downloads the built frontend artifact.
2. Authenticates to AWS with the frontend OIDC role.
3. Runs `npx cdk deploy PortfolioStack --require-approval never`, which uploads the assets to S3 and invalidates the CloudFront cache.
4. Smoke tests the live site.

The backend follows the same pattern in `.github/workflows/deploy-backend.yml` — see the [Backend Documentation](backend/README.md).
