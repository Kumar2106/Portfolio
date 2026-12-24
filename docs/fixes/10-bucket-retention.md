# Fix #10: make the site bucket safe to keep

**Branch:** create `fix/bucket-retention` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #10 in `docs/reviews/2026-12-20-codebase-review.md`.

## What's actually true (checked against the live account)
- **Production imports the live bucket.** `cdk.json` sets `bucketName: kumar-aditya-portfolio`, so `PortfolioStack` imports it with `s3.Bucket.fromBucketName`. CloudFormation doesn't own it, so `cdk destroy` or a stack replacement **can't** delete it.
  - The live stack holds only the BucketDeployment Lambda, its role and policy, its layer, and the custom resource. It has no `AWS::S3::Bucket`.
- **`BucketDeployment` keeps files on stack delete.** `retainOnDelete` defaults to `true`, but the code relies on that default without saying so.
- **The real risk is the other code path.** When no existing bucket is configured, the stack creates a new bucket with `RemovalPolicy.DESTROY` and `autoDeleteObjects: true`. Anyone who deploys without the `cdk.json` context (a fork, or a second environment) gets a site that `cdk destroy` wipes.
- **The live bucket has no versioning**, so one wrong `aws s3 rm` or a bad sync can't be undone. The reviewer fixes that out of band (see Rollout), because CDK doesn't own the bucket.

## 1. `iac/lib/portfolio-stack.ts`
**a. New optional prop** on `PortfolioStackProps`:
```ts
  /**
   * Only for throwaway dev stacks: delete the bucket and its objects with the stack.
   * Default false: the bucket and its objects are retained when the stack is deleted or the bucket is replaced.
   */
  readonly ephemeralBucket?: boolean;
```

**b. In the new-bucket branch** (`new s3.Bucket(...)`):
```ts
      const ephemeral = props?.ephemeralBucket === true;
      this.bucket = new s3.Bucket(this, 'PortfolioFrontendBucket', {
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        versioned: !ephemeral,
        lifecycleRules: ephemeral
          ? undefined
          : [{ noncurrentVersionExpiration: cdk.Duration.days(30) }],
        removalPolicy: ephemeral ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
        autoDeleteObjects: ephemeral,
      });
```
- The lifecycle rule keeps old versions for 30 days so a bad deploy can be rolled back, without storage growing forever.
- Throw an error if `ephemeralBucket` is `true` together with `existingBucketName`, because an imported bucket can't be deleted by the stack. Use the same style as the existing validation errors, with a message like `ephemeralBucket cannot be used with an existing bucket`.

**c. `BucketDeployment`:** add `retainOnDelete: true` explicitly, with a one-line comment: deleting the stack must never delete the site's files. Don't change `prune` or anything else.

## 2. `iac/bin/portfolio-infra.ts`
Read the flag from context or the environment, matching how the other flags are read in this file:
```ts
const ephemeralBucketContext = app.node.tryGetContext('ephemeralBucket');
const ephemeralBucket =
  ephemeralBucketContext === true ||
  ephemeralBucketContext === 'true' ||
  process.env.EPHEMERAL_BUCKET === 'true';
```
Pass `ephemeralBucket` to `new PortfolioStack(...)`. **Don't** add it to `cdk.json`: production must never set it.

## 3. Tests: `iac/test/portfolio-stack.test.ts`
Keep the existing production-config tests. Add these, each building its own `cdk.App` and stack with the `portfolio` qualifier, like the existing setup:
1. **Production (existing bucket):**
   - The template has **no** `AWS::S3::Bucket` and no `Custom::S3AutoDeleteObjects`.
   - The `Custom::CDKBucketDeployment` resource doesn't have `RetainOnDelete: false`. When it's `true`, CDK may leave the property out, so accept a missing value or `true`.
2. **New bucket, default:** no existing bucket/distribution props, no domain.
   - The `AWS::S3::Bucket` has `DeletionPolicy: Retain` and `UpdateReplacePolicy: Retain`.
   - `VersioningConfiguration.Status` is `Enabled`.
   - The lifecycle rule has `NoncurrentVersionExpiration.NoncurrentDays: 30`.
   - There's no `Custom::S3AutoDeleteObjects` resource.
3. **New bucket, `ephemeralBucket: true`:** `DeletionPolicy: Delete`, and a `Custom::S3AutoDeleteObjects` resource exists.
4. **`ephemeralBucket: true` with `existingBucketName`** throws.

If the new-bucket stacks need `frontend/dist` to not exist, or need extra props to synthesize, handle that in the test setup. Don't change production code for it.

## 4. Docs
In `iac/README.md`, or `README.md` if `iac/` has none, add a short "Bucket safety" note:
- The production bucket is imported, so deleting the stack never deletes it or its files.
- Stacks that create their own bucket keep it by default, with versioning and 30-day retention of old versions.
- `-c ephemeralBucket=true` (or `EPHEMERAL_BUCKET=true`) is only for throwaway dev stacks.
- The live bucket's versioning and lifecycle are set outside CDK. Say so in one sentence.

## Done when
- [ ] `cd iac && npm test` passes. Report the count; it was 24.
- [ ] `cd iac && npx tsc --noEmit` passes.
- [ ] `cd iac && npx cdk synth PortfolioStack --profile personal > /dev/null` succeeds, and the production template still has no `AWS::S3::Bucket`. **Don't deploy.**
- [ ] `git diff main --stat` shows only:
  - `iac/lib/portfolio-stack.ts`
  - `iac/bin/portfolio-infra.ts`
  - `iac/test/portfolio-stack.test.ts`
  - the one README
- [ ] Commit with `fix(iac): …` messages. Not pushed.

## Rollout (reviewer does this, not Antigravity)
1. With the user's OK, enable versioning on the live bucket and add a lifecycle rule: expire noncurrent versions after 30 days, and clean up expired delete markers. Use the `personal` profile.
2. Merge. The frontend deploy should be a no-op for the bucket, since production imports it.
3. Check: versioning is `Enabled`, the site returns 200, and the stack still has no bucket resource.
