# Portfolio Contact Service (AWS SAM)

This package contains the **AWS Serverless Application Model (AWS SAM)** backend service for the Kumar Aditya Portfolio contact form.

It exposes a RESTful API via **Amazon API Gateway** backed by an **AWS Lambda function** (Node.js 26) that validates incoming messages and dispatches notifications via **Amazon Simple Email Service (SES)**.

---

## 🏗️ Architecture

```mermaid
graph LR
    Client[Portfolio Frontend] -- POST /contact --> APIGW["API Gateway (REST)"]
    APIGW -- Event Payload --> Lambda["AWS Lambda (Node.js 26)"]
    Lambda -- SendEmailCommand --> SES[Amazon SES<br/>no-reply@aditya.weinventify.com]
    SES -- Delivery --> Inbox[Owner inbox]
    Client -- GET /status --> APIGW
    Lambda -- Health checks --> Sites[Showcased projects]
```

### Key Highlights
- **Input Validation**: Requires name, email, and message; validates email syntax; enforces length limits (name 100, email 254, message 5000 characters); strips line breaks from header fields.
- **Abuse Protection**: API Gateway throttling shared by all callers (`POST /contact` 1 req/s, burst 1, matching the SES sandbox send rate; other methods 2 req/s, burst 5) caps SES volume and cost, and CORS is restricted to the portfolio origin (`AllowedOrigin` parameter). Per-client limiting would require an AWS WAF rate-based rule. The Lambda handler also checks an off-screen honeypot field (`website`) to catch automated form fillers and requires a minimum elapsed time (`elapsedMs >= 3000`) between form load and submission; dropped submissions receive the normal `200` success response without calling SES.
- **Project Status** (`GET /status`): reports whether the showcased projects are up, as `[{ id, name, up, httpStatus, latencyMs, checkedAt }]`. It calls only the addresses listed in `src/status.ts`, with a 3 s timeout each, and caches the results for 60 s per Lambda instance. Any non-2xx answer (redirects included) or timeout is `up: false`, and the response itself stays `200`.
- **Amazon SES**: Dual HTML and plain-text email delivery with `Reply-To` automatically set to the sender's email.
- **Shared Validation Rules**: `src/contact-rules.ts` is the single source of truth for the field length limits and the email format. The Angular app compiles the same file, so it must stay free of imports and of Node or DOM APIs, and a change to it runs both the backend and the frontend pipelines.
- **Least-Privilege IAM**: the function may only call `ses:SendEmail` with `ses:FromAddress` pinned to the configured sender, so it cannot send as any other address.
- **Error Alarms**: CloudWatch alarms (`portfolio-contact-api-api-5xx` on API Gateway 5XX responses and `portfolio-contact-api-lambda-errors` on uncaught Lambda errors) email the recipient through SNS (`portfolio-contact-api-alarms`); the subscription must be confirmed once from the AWS confirmation email.
- **ARM64 Architecture**: Low-latency, cost-efficient execution on AWS Graviton.

---

## 🚀 Getting Started

### Prerequisites
- Node.js 26 (the version CI and Lambda use)
- [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) 1.173 or newer (older versions reject the `nodejs26.x` runtime)
- AWS CLI configured with active credentials (`aws sts get-caller-identity`)

---

### Installation & Build

```bash
cd backend

# Install dependencies
npm install

# Compile TypeScript to dist/
npm run build

# Run unit tests
npm test
```

---

### Local Testing with SAM CLI

Build and start the local API Gateway emulator:
```bash
npm run build
sam build
# The template has no default recipient, so pass the inbox that should receive test messages
RECIPIENT_EMAIL=you@example.com
npm run sam:local -- --parameter-overrides RecipientEmail="$RECIPIENT_EMAIL"   # sam local start-api --port 3000
```
Without `RecipientEmail`, the local API returns 500 for every contact request (by design: the handler never falls back to a hard-coded inbox).

Send a test request:
```bash
curl -X POST http://localhost:3000/contact \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Jane Doe",
    "email": "jane@example.com",
    "message": "Hello from local SAM test!",
    "elapsedMs": 5000
  }'
```

---

### Deployment to AWS

#### 1. Verify SES Identities (One-Time Setup)
Mail is sent from `no-reply@aditya.weinventify.com`, an address on a verified **domain identity**. It's DKIM-signed so it passes DMARC at the recipient, and it needs no mailbox because nothing is ever delivered to it. Visitor replies go to the visitor via `Reply-To`.

SES identities are regional, so create them in the same region the stack is deployed to (`sam deploy` / the `AWS_REGION` secret, default `ap-south-1`):

```bash
DEPLOY_REGION=ap-south-1

# Domain identity with Easy DKIM; add the three returned tokens as CNAMEs
# <token>._domainkey.aditya.weinventify.com -> <token>.dkim.amazonses.com in Route 53
aws sesv2 create-email-identity --email-identity aditya.weinventify.com --region "$DEPLOY_REGION"

# While the account is in the SES sandbox, the recipient must also be verified (click the emailed link)
RECIPIENT_EMAIL=you@example.com   # the inbox that receives contact messages
aws ses verify-email-identity --email-address "$RECIPIENT_EMAIL" --region "$DEPLOY_REGION"
```

The sandbox limits sending to verified recipients (200 emails/day, 1/sec). That's enough here because every message goes to the one verified inbox, so SES production access isn't required. `POST /contact` is throttled to 1 request/sec (burst 1) to stay within the sandbox send rate.

#### 2. Deploy SAM Application
Read the Lambda permissions boundary ARN from the OIDC stack output first:
```bash
BOUNDARY_ARN=$(aws cloudformation describe-stacks --stack-name PortfolioOidcStack \
  --query "Stacks[0].Outputs[?OutputKey=='LambdaBoundaryArn'].OutputValue" --output text --profile personal)
```

Then build and deploy:
```bash
sam build
sam deploy --guided
```
`sam deploy --guided` will prompt for `LambdaPermissionsBoundaryArn` and `RecipientEmail`; paste the `LambdaBoundaryArn` output and your inbox address there.

Or deploy using the pre-configured parameters in `samconfig.toml`:
```bash
sam deploy --parameter-overrides LambdaPermissionsBoundaryArn="$BOUNDARY_ARN" RecipientEmail="$RECIPIENT_EMAIL"
```
CI gets the same value from the repository variable `LAMBDA_BOUNDARY_ARN`.

#### 3. Automated CI/CD Deployment via GitHub Actions
The backend has a dedicated deployment pipeline (`.github/workflows/deploy-backend.yml`) that automatically builds, tests, validates, and deploys changes on push to `main`:
- **Trigger**: Changes in `backend/**` or `.github/workflows/deploy-backend.yml` (path-filtered to run independently from the frontend).
- **Validation**: Runs Vitest unit tests, compiles TypeScript, and validates the SAM template (`sam validate --lint`).
- **OIDC Deployment**: Uses keyless GitHub Actions OIDC (`AWS_BACKEND_ROLE_ARN`) to assume the deployment role, build the SAM package, and execute `sam deploy`.
- **Manual Trigger**: Can be run by hand via `workflow_dispatch`. It always deploys the live `prod` stage.

#### Required GitHub Secrets & Variables
- `AWS_BACKEND_ROLE_ARN`: IAM Role ARN for OIDC authentication (`GitHubActionsPortfolioBackendDeployRole`, output `BackendRoleArn` of `PortfolioOidcStack`).
- `AWS_REGION`: Target AWS region (defaults to `ap-south-1`).
- `CONTACT_RECIPIENT_EMAIL`: **(Required)** Destination email address for contact form submissions.
- `CONTACT_SENDER_EMAIL`: (Optional) Sender address on a verified SES domain identity (defaults to `no-reply@aditya.weinventify.com`).

#### Rollout
1. Before merging, create the repository secret `CONTACT_RECIPIENT_EMAIL` with the inbox address. Otherwise the backend deploy stops with an error.
2. If the change adds AWS resource types that the backend deploy role can't manage yet (for example, the SNS topic and CloudWatch alarms), deploy the updated role policy **before** merging. No workflow deploys `PortfolioOidcStack`, so without this step the backend deploy is denied and rolls back:
   ```bash
   cd iac && npx cdk deploy PortfolioOidcStack --profile personal
   ```
3. Merge. The backend pipeline deploys with the secret's value.
4. After the first deploy that creates the alarm topic, confirm the SNS subscription once from the "AWS Notification – Subscription Confirmation" email. Until then, alarm emails aren't delivered.

#### CloudFormation Outputs
Upon successful deployment, SAM outputs:
- `ContactApiEndpoint`: The public URL (e.g. `https://abc123xyz.execute-api.ap-south-1.amazonaws.com/prod/contact`).
- `HealthApiEndpoint`: The `GET /health` URL.
- `ContactFunctionArn`: The Lambda function ARN.
- `ContactFunctionIamRole`: The IAM role generated for the contact Lambda.
- `AlarmTopicArn`: SNS Topic ARN for CloudWatch error alarms.
