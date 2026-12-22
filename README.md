# Kumar Aditya — Senior Backend & DevOps Portfolio

[![Deploy Frontend to AWS](https://github.com/Kumar2106/Portfolio/actions/workflows/deploy.yml/badge.svg)](https://github.com/Kumar2106/Portfolio/actions/workflows/deploy.yml)
[![Deploy Backend Contact API](https://github.com/Kumar2106/Portfolio/actions/workflows/deploy-backend.yml/badge.svg)](https://github.com/Kumar2106/Portfolio/actions/workflows/deploy-backend.yml)
[![Live Site](https://img.shields.io/badge/Live-aditya.weinventify.com-00e5ff?style=flat&logo=amazon-aws)](https://aditya.weinventify.com)

A modern, cloud-native developer portfolio application built with **Angular (Signals & Standalone Components)** and provisioned on AWS using **AWS CDK v2 (TypeScript)** with a private S3 origin, CloudFront CDN (Origin Access Control), Route 53, and ACM SSL, deployed via a secure, keyless **GitHub Actions OIDC** pipeline.

---

## 📁 Repository Structure

The repository is modularized into these packages:

```
Portfolio/
├── frontend/               # Angular 22 Single Page Application
│   ├── src/                # Application components, signals & styling
│   ├── public/             # Static assets (favicons, etc.)
│   ├── angular.json        # Angular workspace configuration
│   └── package.json        # Frontend dependencies & scripts
├── backend/                # Serverless Contact Service (AWS SAM)
│   ├── src/                # Lambda handler (TypeScript, SES client)
│   ├── test/               # Vitest unit tests
│   ├── template.yaml       # AWS SAM template (Lambda, API Gateway, SES policy)
│   ├── samconfig.toml      # SAM CLI deployment & local runtime settings
│   └── package.json        # Backend dependencies & scripts
├── iac/                    # AWS Cloud Development Kit (CDK v2) Package
│   ├── bin/                # CDK application entry point
│   ├── lib/                # Infrastructure stack (S3, CloudFront OAC, Route53, SPA routing)
│   ├── cdk.json            # CDK configuration & context
│   └── package.json        # CDK dependencies & scripts
├── e2e/                    # Playwright smoke test of the built and the published site
├── .github/workflows/      # Automated CI/CD deployment pipelines
└── README.md
```

---

## 🌟 Key Features

* **Interactive DevOps Playground:**
  * **System Architecture:** Cloud-native microservices flow (Spring Boot, Apache Kafka, PostgreSQL Aurora, Iceberg Lakehouse).
  * **AWS Cost Calculator:** Real-time infrastructure cost estimator with dynamic savings calculation.
  * **API Client Simulator:** Interactive HTTP request/response inspector with simulated payloads.
  * **CI/CD Pipeline Simulator:** Real-time build, test, Docker containerization, and ECS deployment terminal emulator.
* **Portfolio AWS Hosting Section:**
  * Standalone interactive architecture diagram visualizing how this portfolio is deployed globally using Route 53, CloudFront CDN, ACM SSL, and a private S3 origin bucket with Origin Access Control (OAC).
* **Responsive & Adaptive UI:**
  * Fully responsive mobile layout with an animated slide-in drawer menu and touch-optimized diagram exploration.
  * Adaptive container layout designed for ultra-wide monitors, MacBooks, and laptop viewports.
* **Theme System:**
  * Dark & Light modes with persistent `localStorage` preference and an eye-friendly initial theme selection modal.

---

## 🛠️ Tech Stack

* **Frontend:** Angular 22, TypeScript, Reactive Signals, CSS3 Custom Properties
* **Backend:** AWS SAM (Serverless Application Model), AWS Lambda (Node.js 22 / ARM64), Amazon API Gateway, Amazon SES
* **Infrastructure as Code (IaC):** AWS CDK v2 (TypeScript), CloudFormation
* **AWS Services:** Amazon S3 (Private), CloudFront CDN (Origin Access Control), Route 53, ACM (SSL/TLS), Lambda, API Gateway, SES
* **Testing:** Vitest, Angular TestBed
* **CI/CD & Automation:** GitHub Actions (OIDC keyless authentication)

---

## 🚀 Getting Started

### Prerequisites
* Node.js `^22.22.3` or `^24.15.0` (required by Angular 22)
* npm `^10.0.0` or higher
* AWS CLI configured (`aws configure` or SSO)

---

### 1. Frontend Development (`frontend/`)

```bash
cd frontend

# Install dependencies
npm install

# Start local dev server (http://localhost:4200)
npm start

# Run unit tests
npm test

# Lint and formatting (CI runs both; `npm run format` rewrites files)
npm run lint
npm run format:check

# Build production bundle
npm run build
```

Compiled static artifacts are generated in `frontend/dist/portfolio-app/browser`.

Search and link-preview tags (description, Open Graph, Twitter, `Person` JSON-LD) are static in `frontend/src/index.html`; the preview image `public/og-image.png` is rendered from `frontend/design/social-card.html` (command in that file).

The contact form's API URL is `contactApiUrl` in `frontend/src/environments/environment.ts`. `npm start` and the tests use `environment.development.ts`, where it is empty and sending is only simulated. A new API origin also needs adding to the CSP in `frontend/src/index.html`.

---

### 2. Infrastructure as Code (`iac/`)

The infrastructure provisions a private S3 origin, CloudFront distribution with Origin Access Control (OAC), error pages, and optional Route 53 / ACM SSL mapping. The live site's distribution is the hand-made one imported into the stack; see `iac/README.md`.

```bash
cd iac

# Install dependencies
npm install

# Compile TypeScript
npm run build

# Synthesize CloudFormation template
npm run synth

# Preview infrastructure changes
npm run diff

# Deploy stack to AWS (ensure frontend is built first: cd ../frontend && npm run build)
npm run deploy

# Or deploy with custom domain and certificate
npx cdk deploy -c domainName="aditya.weinventify.com" \
               -c certificateArn="arn:aws:acm:us-east-1:123456789012:certificate/..." \
               -c hostedZoneId="Z1234567890ABC"
```

> [!TIP]
> Use `./deploy-aws.sh` from the repository root to automatically build the frontend and deploy the CDK stack in a single step.

For more details, see the [IaC Documentation](iac/README.md).

---

### 3. Backend Contact Service (`backend/`)

A serverless backend built with **AWS SAM**, exposing an API Gateway endpoint (`POST /contact`) backed by an AWS Lambda function that validates incoming submissions and delivers email notifications via Amazon SES.

```bash
cd backend

# Install dependencies
npm install

# Run unit tests
npm test

# Lint and formatting (CI runs both; `npm run format` rewrites files)
npm run lint
npm run format:check

# Build TypeScript to dist/
npm run build

# Build SAM application
sam build

# Start local API Gateway simulation (http://localhost:3000)
npm run sam:local

# Deploy to AWS (guided or configured)
sam deploy --guided
```

For more details, see the [Backend Documentation](backend/README.md).

---

## ☁️ Deployment Pipelines (CI/CD)

The portfolio services are deployed to AWS via GitHub Actions using **AWS OpenID Connect (OIDC)** authentication (zero long-lived credentials stored in GitHub), decoupled using path filtering:

Each pipeline runs its test/validate job on pull requests to `main` that match its path filters; the deploy job runs only on pushes to `main` (or `workflow_dispatch`). Third-party actions are pinned to commit SHAs and kept current by Dependabot (`.github/dependabot.yml`).

### 1. Frontend & Hosting Pipeline (`.github/workflows/deploy.yml`)
- **Trigger**: Changes to `frontend/**`, `iac/**`, `e2e/**`, `backend/src/contact-rules.ts`, or `.github/workflows/deploy.yml`.
- **Process**:
  1. Runs the Angular unit tests and compiles the production bundle (`frontend/dist/portfolio-app/browser`), shared with the deploy job as a build artifact.
  2. Smoke tests the build in a browser (`e2e/`), then builds the CDK app and runs `cdk synth`.
  3. Assumes the frontend OIDC role (`AWS_FRONTEND_ROLE_ARN`).
  4. Runs `cdk deploy PortfolioStack`, whose `BucketDeployment` uploads the assets to the private S3 bucket and invalidates the CloudFront cache (`/*`).
  5. Runs the same smoke test against the published site. The contact API is faked, so no email is sent. To run it locally, after building the frontend: `cd e2e && npm ci && PW_CHANNEL=chrome npm test`.

### 2. Backend Serverless API Pipeline (`.github/workflows/deploy-backend.yml`)
- **Trigger**: Changes to `backend/**` or `.github/workflows/deploy-backend.yml` (or `workflow_dispatch` with a stage input).
- **Process**:
  1. Runs the Vitest unit tests and compiles TypeScript.
  2. Validates the SAM template with `sam validate --lint` and runs `sam build`.
  3. Assumes the backend OIDC role (`AWS_BACKEND_ROLE_ARN`) and runs `sam deploy --resolve-s3`.
  4. Prints the public contact and health endpoints as workflow notices.
  - **Error Alarms**: CloudWatch alarms on API Gateway 5XX responses and Lambda errors email the recipient through SNS; the subscription must be confirmed once from the AWS confirmation email.

The default region for both pipelines is `ap-south-1` (override with the `AWS_REGION` secret).

For complete setup instructions, see the [AWS Deployment Guide](deployment_guide.md).

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
