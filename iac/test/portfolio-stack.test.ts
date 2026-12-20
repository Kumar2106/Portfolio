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
    ]);

    const resources = templateJson.Resources ?? {};
    const resourceEntries = Object.entries(resources) as Array<[string, { Type: string }]>;
    expect(resourceEntries.length).toBeGreaterThan(0);

    for (const [, res] of resourceEntries) {
      expect(allowedResourceTypes.has(res.Type)).toBe(true);
    }
  });
});
