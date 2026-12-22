import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { PortfolioStack } from '../lib/portfolio-stack.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

// The live config at import time (aws cloudfront get-distribution-config).
const live: any = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures/live-distribution-config.json'), 'utf8')
).DistributionConfig;

// Fields the template changes on purpose, relative to the fixture. Empty while the import
// is pending: the imported template must equal the live distribution exactly.
const INTENDED_CHANGES: Record<string, unknown> = {};

const items = (x: any) => x?.Items ?? [];

/** The live config written the way AWS::CloudFront::Distribution expects it. */
function liveAsCloudFormation(): Record<string, unknown> {
  // Everything the template leaves out must be empty or off on the live distribution,
  // or the first update would reset it.
  const d = live.DefaultCacheBehavior;
  const unmodelled: Record<string, unknown> = {
    'Logging.Enabled': live.Logging.Enabled,
    'CacheBehaviors.Quantity': live.CacheBehaviors.Quantity,
    'OriginGroups.Quantity': live.OriginGroups.Quantity,
    ContinuousDeploymentPolicyId: live.ContinuousDeploymentPolicyId,
    'DefaultCacheBehavior.FunctionAssociations': d.FunctionAssociations.Quantity,
    'DefaultCacheBehavior.LambdaFunctionAssociations': d.LambdaFunctionAssociations.Quantity,
    'DefaultCacheBehavior.TrustedSigners': d.TrustedSigners.Quantity,
    'DefaultCacheBehavior.TrustedKeyGroups': d.TrustedKeyGroups.Quantity,
    'DefaultCacheBehavior.FieldLevelEncryptionId': d.FieldLevelEncryptionId,
    'DefaultCacheBehavior.ResponseHeadersPolicyId': d.ResponseHeadersPolicyId ?? '',
    'DefaultCacheBehavior.OriginRequestPolicyId': d.OriginRequestPolicyId ?? '',
    'DefaultCacheBehavior.RealtimeLogConfigArn': d.RealtimeLogConfigArn ?? '',
    'DefaultCacheBehavior.GrpcConfig.Enabled': d.GrpcConfig?.Enabled ?? false,
  };
  expect(unmodelled).toEqual({
    'Logging.Enabled': false,
    'CacheBehaviors.Quantity': 0,
    'OriginGroups.Quantity': 0,
    ContinuousDeploymentPolicyId: '',
    'DefaultCacheBehavior.FunctionAssociations': 0,
    'DefaultCacheBehavior.LambdaFunctionAssociations': 0,
    'DefaultCacheBehavior.TrustedSigners': 0,
    'DefaultCacheBehavior.TrustedKeyGroups': 0,
    'DefaultCacheBehavior.FieldLevelEncryptionId': '',
    'DefaultCacheBehavior.ResponseHeadersPolicyId': '',
    'DefaultCacheBehavior.OriginRequestPolicyId': '',
    'DefaultCacheBehavior.RealtimeLogConfigArn': '',
    'DefaultCacheBehavior.GrpcConfig.Enabled': false,
  });

  return {
    Aliases: items(live.Aliases),
    Comment: live.Comment,
    DefaultRootObject: live.DefaultRootObject,
    Enabled: live.Enabled,
    HttpVersion: live.HttpVersion,
    IPV6Enabled: live.IsIPV6Enabled,
    PriceClass: live.PriceClass,
    WebACLId: live.WebACLId,
    Staging: live.Staging,
    Origins: items(live.Origins).map((o: any) => {
      expect(o.CustomHeaders.Quantity).toBe(0);
      return {
        Id: o.Id,
        DomainName: o.DomainName,
        OriginPath: o.OriginPath,
        OriginAccessControlId: o.OriginAccessControlId,
        S3OriginConfig: {
          OriginAccessIdentity: o.S3OriginConfig.OriginAccessIdentity,
          OriginReadTimeout: o.S3OriginConfig.OriginReadTimeout,
        },
        ConnectionAttempts: o.ConnectionAttempts,
        ConnectionTimeout: o.ConnectionTimeout,
        OriginShield: { Enabled: o.OriginShield.Enabled },
      };
    }),
    DefaultCacheBehavior: {
      TargetOriginId: d.TargetOriginId,
      ViewerProtocolPolicy: d.ViewerProtocolPolicy,
      AllowedMethods: [...items(d.AllowedMethods)].sort(),
      CachedMethods: [...items(d.AllowedMethods.CachedMethods)].sort(),
      Compress: d.Compress,
      CachePolicyId: d.CachePolicyId,
      SmoothStreaming: d.SmoothStreaming,
    },
    CustomErrorResponses: items(live.CustomErrorResponses).map((e: any) => ({
      ErrorCode: e.ErrorCode,
      ResponseCode: Number(e.ResponseCode),
      ResponsePagePath: e.ResponsePagePath,
      ErrorCachingMinTTL: e.ErrorCachingMinTTL,
    })),
    ViewerCertificate: {
      AcmCertificateArn: live.ViewerCertificate.ACMCertificateArn,
      SslSupportMethod: live.ViewerCertificate.SSLSupportMethod,
      MinimumProtocolVersion: live.ViewerCertificate.MinimumProtocolVersion,
    },
    Restrictions: {
      GeoRestriction: { RestrictionType: live.Restrictions.GeoRestriction.RestrictionType },
    },
  };
}

function synth(props: Partial<ConstructorParameters<typeof PortfolioStack>[2]> = {}) {
  const stack = new PortfolioStack(new cdk.App(), 'PortfolioStack', {
    domainName: 'aditya.weinventify.com',
    existingBucketName: 'kumar-aditya-portfolio',
    existingDistributionId: 'E2GV3YO0H8G1TK',
    existingDistributionDomainName: 'd1up7aq7s8u9o9.cloudfront.net',
    synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
    ...props,
  });
  return Template.fromStack(stack).toJSON();
}

describe('Imported live distribution', () => {
  const template = synth();
  const distributions = Object.entries(template.Resources).filter(
    ([, r]: [string, any]) => r.Type === 'AWS::CloudFront::Distribution'
  ) as Array<[string, any]>;

  it('declares exactly one distribution, with a pinned logical ID and Retain', () => {
    expect(distributions.map(([id]) => id)).toEqual(['PortfolioLiveDistribution']);
    const [, dist] = distributions[0];
    expect(dist.DeletionPolicy).toBe('Retain');
    expect(dist.UpdateReplacePolicy).toBe('Retain');
  });

  it('matches the live config field for field, apart from intended changes', () => {
    const config = { ...distributions[0][1].Properties.DistributionConfig };
    config.DefaultCacheBehavior = {
      ...config.DefaultCacheBehavior,
      AllowedMethods: [...config.DefaultCacheBehavior.AllowedMethods].sort(),
      CachedMethods: [...config.DefaultCacheBehavior.CachedMethods].sort(),
    };
    expect(config).toEqual({ ...liveAsCloudFormation(), ...INTENDED_CHANGES });
  });

  it('keeps the WAF web ACL, certificate and OAC that cdk.json names', () => {
    const context = JSON.parse(fs.readFileSync(path.join(__dirname, '../cdk.json'), 'utf8')).context;
    const config = distributions[0][1].Properties.DistributionConfig;
    expect(config.WebACLId).toBe(context.distributionWebAclArn);
    expect(config.ViewerCertificate.AcmCertificateArn).toBe(context.distributionCertificateArn);
    expect(config.Origins[0].OriginAccessControlId).toBe('E1J81458BA6GC3');
    expect(context.distributionId).toBe('E2GV3YO0H8G1TK');
  });

  it('keeps the live Name tag', () => {
    expect(distributions[0][1].Properties.Tags).toEqual([
      { Key: 'Name', Value: 'Portfolio website aditya' },
    ]);
  });

  it('refuses to model a different distribution', () => {
    expect(() => synth({ existingDistributionId: 'E3P87CEWTHJMV6' })).toThrow(
      /must be E2GV3YO0H8G1TK/
    );
    expect(() => synth({ existingDistributionDomainName: 'd111111abcdef8.cloudfront.net' })).toThrow(
      /must be E2GV3YO0H8G1TK/
    );
  });
});
