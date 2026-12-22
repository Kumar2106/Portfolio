import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { PortfolioStack } from '../lib/portfolio-stack.ts';

describe('PortfolioStack', () => {
  const app = new cdk.App();
  const stack = new PortfolioStack(app, 'PortfolioStack', {
    domainName: 'aditya.weinventify.com',
    existingBucketName: 'kumar-aditya-portfolio',
    existingDistributionId: 'E2GV3YO0H8G1TK',
    existingDistributionDomainName: 'd1up7aq7s8u9o9.cloudfront.net',
    synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
  });
  const template = Template.fromStack(stack);
  const templateJson = template.toJSON();

  it('uses the /cdk-bootstrap/portfolio/version bootstrap parameter', () => {
    expect(templateJson.Parameters?.BootstrapVersion?.Default).toBe(
      '/cdk-bootstrap/portfolio/version'
    );
  });

  it('attaches a PermissionsBoundary to every AWS::IAM::Role', () => {
    const roles = template.findResources('AWS::IAM::Role');
    const roleEntries = Object.entries(roles);
    expect(roleEntries.length).toBeGreaterThan(0);

    for (const [, role] of roleEntries) {
      expect(role.Properties?.PermissionsBoundary).toBeDefined();
    }
  });

  it('only synthesizes resource types covered by PortfolioCdkExecPolicy', () => {
    const allowedResourceTypes = new Set([
      'AWS::IAM::Role',
      'AWS::IAM::Policy',
      'AWS::Lambda::Function',
      'AWS::Lambda::LayerVersion',
      'Custom::CDKBucketDeployment',
      'AWS::CDK::Metadata',
      'AWS::CloudFront::Distribution',
      'AWS::CloudFront::ResponseHeadersPolicy',
    ]);

    const resources = templateJson.Resources ?? {};
    const resourceEntries = Object.entries(resources) as Array<[string, { Type: string }]>;
    expect(resourceEntries.length).toBeGreaterThan(0);

    for (const [, res] of resourceEntries) {
      expect(allowedResourceTypes.has(res.Type)).toBe(true);
    }
  });

  it('has no AWS::S3::Bucket or Custom::S3AutoDeleteObjects in production reuse mode', () => {
    expect(Object.keys(template.findResources('AWS::S3::Bucket'))).toHaveLength(0);
    expect(Object.keys(template.findResources('Custom::S3AutoDeleteObjects'))).toHaveLength(0);
  });

  it('retains deployed files on stack delete in Custom::CDKBucketDeployment', () => {
    const deployments = Object.values(template.findResources('Custom::CDKBucketDeployment'));
    expect(deployments.length).toBeGreaterThan(0);

    for (const deployment of deployments) {
      const retainOnDelete = deployment.Properties?.RetainOnDelete;
      expect(retainOnDelete === undefined || retainOnDelete === true).toBe(true);
    }
  });
});

describe('PortfolioStack (new bucket)', () => {
  it('retains the bucket by default with versioning and 30-day noncurrent expiration', () => {
    const app = new cdk.App();
    const stack = new PortfolioStack(app, 'PortfolioNewBucketStack', {
      synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
    });
    const template = Template.fromStack(stack);

    const buckets = Object.values(template.findResources('AWS::S3::Bucket'));
    expect(buckets).toHaveLength(1);
    const bucket = buckets[0];

    expect(bucket.DeletionPolicy).toBe('Retain');
    expect(bucket.UpdateReplacePolicy).toBe('Retain');
    expect(bucket.Properties?.VersioningConfiguration?.Status).toBe('Enabled');
    expect(bucket.Properties?.LifecycleConfiguration?.Rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          NoncurrentVersionExpiration: expect.objectContaining({
            NoncurrentDays: 30,
          }),
        }),
      ])
    );
    expect(Object.keys(template.findResources('Custom::S3AutoDeleteObjects'))).toHaveLength(0);
  });

  it('deletes the bucket and adds auto-delete when ephemeralBucket is true', () => {
    const app = new cdk.App();
    const stack = new PortfolioStack(app, 'PortfolioEphemeralBucketStack', {
      ephemeralBucket: true,
      synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
    });
    const template = Template.fromStack(stack);

    const buckets = Object.values(template.findResources('AWS::S3::Bucket'));
    expect(buckets).toHaveLength(1);
    expect(buckets[0].DeletionPolicy).toBe('Delete');
    expect(
      Object.keys(template.findResources('Custom::S3AutoDeleteObjects')).length
    ).toBeGreaterThan(0);
  });

  it('throws when ephemeralBucket is true together with existingBucketName', () => {
    const app = new cdk.App();
    expect(
      () =>
        new PortfolioStack(app, 'PortfolioInvalidEphemeralStack', {
          existingBucketName: 'kumar-aditya-portfolio',
          existingDistributionId: 'E2GV3YO0H8G1TK',
          existingDistributionDomainName: 'd1up7aq7s8u9o9.cloudfront.net',
          ephemeralBucket: true,
          synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
        })
    ).toThrow(/ephemeralBucket cannot be used with an existing bucket/);
  });
});
