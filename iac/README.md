# Portfolio Infrastructure (AWS CDK)

This package contains the **AWS Cloud Development Kit (AWS CDK v2)** TypeScript code for deploying the Kumar Aditya Portfolio to AWS.

---

## 🏗️ Architecture

The infrastructure provisions a production-grade, highly available, and secure serverless web hosting setup:

1. **Private S3 Origin Bucket**:
   - `BlockPublicAccess`: All 4 public access blocks enabled.
   - Server-side encryption: S3-Managed (`AES-256`).
   - Strict SSL enforcement (`aws:SecureTransport: true`).
   - Retained on stack deletion by default; delete-with-stack is opt-in for throwaway dev stacks (`ephemeralBucket`).
   - **Reuse mode**: when `distributionId`, `bucketName` and `distributionDomainName` are supplied together (via `cdk.json` context or the `DISTRIBUTION_ID` / `BUCKET_NAME` / `DISTRIBUTION_DOMAIN_NAME` environment variables), the stack imports the existing live bucket and distribution instead of creating new ones, and deploys assets without pruning existing objects. The bucket keeps its existing configuration, so verify Block Public Access and its TLS-only bucket policy yourself. The live distribution is imported into the stack and managed by `lib/live-distribution.ts` (see *Importing the live distribution* below): change it there, not in the console.
   - **Bucket safety**: the production bucket is imported, so deleting the stack never deletes it or its files, and the live bucket's versioning and lifecycle are set outside CDK. Stacks that create their own bucket keep it by default (`RemovalPolicy.RETAIN`), with versioning enabled and 30-day retention of noncurrent versions; pass `-c ephemeralBucket=true` (or `EPHEMERAL_BUCKET=true`) only for throwaway dev stacks.
2. **CloudFront CDN Distribution**:
   - Origin configured with **Origin Access Control (OAC)** (zero direct public S3 access).
   - HTTPS redirect with TLSv1.2_2021 minimum protocol security.
   - Caching optimized with automatic Brotli and Gzip compression.
   - **Error responses (live site)**: `/` serves `index.html` as the default root object, and a missing path returns `/404.html` with status 404. S3 answers 403 for a missing key (CloudFront has no `s3:ListBucket`), so the rule maps 403. CloudFront's own 403s get the same page: a method other than GET or HEAD, or a WAF block (the WAF rule groups are currently in Count mode, so it blocks nothing). A stack that creates its own distribution still rewrites 403 and 404 to `/index.html` with HTTP 200.
   - **Security headers**: the distribution is on CloudFront's Free pricing plan, which rejects custom response headers policies, so it uses AWS's `Managed-SecurityHeadersPolicy` (HSTS one year, `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `X-XSS-Protection`). The Content-Security-Policy is a `<meta>` tag in `frontend/src/index.html`; `frame-ancestors` is ignored there, so framing is limited by `X-Frame-Options`. No `Permissions-Policy` is sent.
   - **Still managed by hand**: the site bucket and its policy, the WAF web ACL, the Route 53 records and the ACM certificate.
3. **Automated Deployment (`BucketDeployment`)**:
   - When the frontend production bundle is compiled (`frontend/dist/portfolio-app/browser`), CDK automatically synchronizes the files to S3 and triggers a CloudFront invalidation (`/*`).
   - Content-hashed build files are uploaded with `Cache-Control: public, max-age=31536000, immutable`; everything else (`index.html`, `404.html`, `robots.txt`, `sitemap.xml`, ...) with `no-cache`. A file in `frontend/public` must not be named like a hashed one (`name-XXXXXXXX.js`/`.css`, or anything like that under `media/`).
4. **Custom Domain & SSL (Optional)**:
   - Route 53 A and AAAA alias records.
   - AWS Certificate Manager (ACM) SSL/TLS certificate in `us-east-1`.
5. **GitHub Actions OIDC Authentication (`PortfolioOidcStack`)**:
   - Provisions the OpenID Connect (OIDC) Identity Provider for `token.actions.githubusercontent.com`.
   - Creates two isolated, least-privilege IAM roles:
     - `GitHubActionsPortfolioFrontendDeployRole`: Scoped to AWS CDK, S3 origin bucket, and CloudFront CDN.
     - `GitHubActionsPortfolioBackendDeployRole`: Scoped to AWS SAM, CloudFormation, Lambda, and API Gateway.

---

## 🚀 Getting Started

### Prerequisites
- Node.js `^20.0.0` or `^22.0.0`
- AWS CLI configured with valid credentials (`aws sts get-caller-identity --profile personal`)
- AWS CDK CLI: `npm install -g aws-cdk` (or use local `npx cdk`)

### Installation
```bash
npm install
```

### Build & Synthesize CloudFormation Template
```bash
npm run build
npm run synth
```

### 1. Provision GitHub Actions OIDC Roles (One-Time Setup)
```bash
# Deploys OIDC provider and both frontend & backend IAM deploy roles using personal profile
npx cdk deploy PortfolioOidcStack --profile personal

# If the GitHub OIDC provider already exists in your AWS account:
npx cdk deploy PortfolioOidcStack -c existingOidcProvider=true --profile personal
```
Copy the stack outputs into your GitHub repository secrets:
- `AWS_FRONTEND_ROLE_ARN`: Value of `FrontendRoleArn`
- `AWS_BACKEND_ROLE_ARN`: Value of `BackendRoleArn`
- `AWS_REGION`: `ap-south-1` (or your target region)

And into your GitHub repository variables:
- `LAMBDA_BOUNDARY_ARN`: Value of `LambdaBoundaryArn`

#### Backend Permissions Boundary Rollout
`PortfolioOidcStack` attaches a permissions boundary (`PortfolioLambdaBoundary`) to any Lambda execution role created or modified by the backend deploy role so that the deploy role cannot escalate privileges by granting admin permissions to a Lambda function.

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
4. Run the backend deployment pipeline (`sam deploy`), which attaches the boundary to the existing Lambda execution role via `PutRolePermissionsBoundary`.
5. Verify with `aws iam get-role --role-name <ContactFunctionRole> --query Role.PermissionsBoundary` and confirm the contact form still sends.

#### Frontend CDK bootstrap (qualifier `portfolio`)
`PortfolioStack` uses a dedicated CDK bootstrap qualifier (`portfolio`) with a least-privilege execution policy (`PortfolioCdkExecPolicy`) and resource permissions boundary (`PortfolioCdkResourceBoundary`) instead of the shared default `hnb659fds` bootstrap.

Rollout order (run from `iac/`, and always pass `--profile personal` to `cdk synth`/`deploy` so the CLI uses the right AWS account):
1. Deploy the OIDC stack locally (`cd iac && npx cdk deploy PortfolioOidcStack --profile personal`). From this point until step 5, the frontend pipeline on `main` cannot deploy; the live site is unaffected.
2. Bootstrap once from `iac/` using the restricted bootstrap template:
   ```bash
   npx cdk bootstrap aws://891377078590/ap-south-1 --qualifier portfolio --toolkit-stack-name CDKToolkitPortfolio --template bootstrap/portfolio-bootstrap.yaml --cloudformation-execution-policies "$CDK_EXEC_POLICY_ARN" --profile personal
   ```
   (`CDK_EXEC_POLICY_ARN` comes from the `CdkExecPolicyArn` stack output.)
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
> If `PortfolioStack` later creates new resource types, `PortfolioCdkExecPolicy` must be extended in the same PR.

#### Importing the live distribution (review item #1)
**Done on 2026-12-22**; the steps are kept in case the resource ever has to be imported again. The distribution `E2GV3YO0H8G1TK` was made by hand. `lib/live-distribution.ts` models it field for field, and `cdk import` adopts it into `PortfolioStack` without changing it: no new distribution, no alias or DNS change. Run this **once**, by hand, from the PR branch that adds it, **before** that PR merges. Until it merges, merge nothing else to `main`: a CI deploy of the old template would drop the resource from the stack again (Retain means nothing is deleted, but the import would have to be redone).

Prerequisite: `PortfolioOidcStack` deployed with the CloudFront permissions (`PortfolioCdkExecPolicy` v3 or later).

From `iac/`, with the frontend built at the same commit (`cd ../frontend && npm run build && cd ../iac`):
1. Check the template still matches live. This rewrites the test fixture with today's config; `git diff` must show nothing, and the tests must pass:
   ```bash
   aws cloudfront get-distribution-config --id E2GV3YO0H8G1TK --profile personal > test/fixtures/live-distribution-config.json
   git diff --exit-code test/fixtures/live-distribution-config.json && npm test
   ```
   If the fixture changed, someone edited the distribution since the PR was written: stop, and update `lib/live-distribution.ts` first.
2. `npx cdk diff PortfolioStack --profile personal`: expect only `[+] AWS::CloudFront::Distribution PortfolioLiveDistribution` (and CDK metadata). It creates and deletes a change set to compute the diff; nothing is applied.
3. Import:
   ```bash
   npx cdk import PortfolioStack --profile personal --resource-mapping scripts/import-mapping.json
   ```
   It should import without asking anything. If it lists resources with "pending updates" and asks `Perform import?`, answer **no** and stop: something other than the distribution differs from the deployed stack (usually a frontend build from a different commit). If it ever asks `Finish with a cdk deploy now?`, answer **no**: that would deploy this branch to the live site before merge. If the import fails, CloudFormation rolls it back and the distribution is untouched.
4. Confirm (both read-only):
   ```bash
   aws cloudformation describe-stack-resource --stack-name PortfolioStack --logical-resource-id PortfolioLiveDistribution --region ap-south-1 --profile personal --query 'StackResourceDetail.[PhysicalResourceId,ResourceStatus]' --output text
   aws cloudformation detect-stack-resource-drift --stack-name PortfolioStack --logical-resource-id PortfolioLiveDistribution --region ap-south-1 --profile personal --query 'StackResourceDrift.StackResourceDriftStatus' --output text
   ```
   Expect `E2GV3YO0H8G1TK UPDATE_COMPLETE` and `IN_SYNC`. The resource ends as `UPDATE_COMPLETE` (the stack as `IMPORT_COMPLETE`) because CloudFormation applies stack-level tags right after importing. That step gives the distribution a new `ETag` without changing its config, so refresh the fixture (step 1's first command) and commit it.
5. Merge the PR. Its CI deploy must show no change to the distribution.

After the import, any change to the distribution goes through `lib/live-distribution.ts`, and `test/live-distribution.test.ts` lists it in `INTENDED_CHANGES` until it is live; then refresh the fixture with the command in step 1 and empty `INTENDED_CHANGES` again. Don't edit the distribution in the console: the next deploy would undo it.

#### CloudFront permissions (review item #1)
The live distribution is imported into `PortfolioStack`, so `PortfolioCdkExecPolicy` lets CloudFormation:
- read, update and tag **only** the distribution named by the `distributionId` context; it can never create a distribution, and `DeleteDistribution` on it is denied;
- make the read-only calls the distribution's update handler lists (`GetVpcOrigin`, `GetConnectionGroup`);
- read the exact WAF web ACL and ACM certificate on the distribution (`distributionWebAclArn`, `distributionCertificateArn` context), so resubmitting the config can't fail on a read check;
- create and manage response headers policies, for the security headers of review item #2.
  These can't be scoped to this site: the type can't be tagged and has no condition keys, so the grant covers every response headers policy in the account. None is in use: the Free pricing plan rejects them, so these grants are currently unused. If you ever create one for another site here, narrow this statement to this site's policy ID first.

The frontend GitHub role gets no CloudFront changes. Deploy `PortfolioOidcStack` by hand (`npx cdk deploy PortfolioOidcStack --profile personal`) **before** `cdk import` or any `PortfolioStack` change that touches the distribution; otherwise CloudFormation fails with `AccessDenied` and rolls back.

---

### 2. Deploy Portfolio Hosting Infrastructure

> [!IMPORTANT]
> The CDK stack deploys static assets via `BucketDeployment` only when `frontend/dist/portfolio-app/browser` exists. Always build the frontend application **before** deploying the stack on a clean checkout.

#### Recommended: One-Command Automated Deployment
Use the root deployment script which compiles the frontend and deploys the CDK infrastructure sequentially:
```bash
./deploy-aws.sh
```

#### Manual Deployment

1. **Build frontend assets**:
   ```bash
   cd ../frontend && npm install && npm run build && cd ../iac
   ```

2. **Deploy infrastructure via CDK**:
   ```bash
   # Standard deployment (CloudFront generated domain)
   npx cdk deploy PortfolioStack

   # Custom domain deployment with Route 53 and ACM certificate
   npx cdk deploy PortfolioStack -c domainName="aditya.weinventify.com" \
                                 -c certificateArn="arn:aws:acm:us-east-1:123456789012:certificate/..." \
                                 -c hostedZoneId="Z1234567890ABC"
   ```

### Destroy Infrastructure
To tear down the portfolio hosting infrastructure without removing CI/CD authentication:
```bash
npx cdk destroy PortfolioStack
```

> [!WARNING]
> Running `npx cdk destroy --all` will also tear down `PortfolioOidcStack`, destroying the GitHub Actions deploy role and OIDC provider. Only use `--all` if you intend to completely dismantle all infrastructure including CI/CD access.
