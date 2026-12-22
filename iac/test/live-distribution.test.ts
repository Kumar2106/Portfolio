import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { PortfolioStack } from '../lib/portfolio-stack.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */

// The live config, exactly as `aws cloudfront get-distribution-config --id E2GV3YO0H8G1TK`
// prints it. Refresh it with that command; its ETag changes whenever the config does.
const live: any = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures/live-distribution-config.json'), 'utf8')
).DistributionConfig;

// Fields the template changes on purpose, relative to the fixture. Keep it empty except in a
// PR that changes the live distribution; refresh the fixture and empty it again once live.
const INTENDED_CHANGES: Record<string, unknown> = {};

const items = (x: any) => x?.Items ?? [];

// Live fields the template carries (CallerReference is fixed by CloudFront and not sent).
const MODELLED: RegExp[] = [
  /^CallerReference$/,
  /^Aliases\.(Quantity|Items\[\d+\])$/,
  /^(Comment|DefaultRootObject|Enabled|HttpVersion|IsIPV6Enabled|PriceClass|WebACLId|Staging)$/,
  /^Origins\.Quantity$/,
  /^Origins\.Items\[0\]\.(Id|DomainName|OriginPath|OriginAccessControlId|ConnectionAttempts|ConnectionTimeout|OriginShield\.Enabled)$/,
  /^Origins\.Items\[0\]\.S3OriginConfig\.(OriginAccessIdentity|OriginReadTimeout)$/,
  /^DefaultCacheBehavior\.(TargetOriginId|ViewerProtocolPolicy|Compress|CachePolicyId|SmoothStreaming)$/,
  // Set by the template; absent from the fixture until it is refreshed.
  /^DefaultCacheBehavior\.ResponseHeadersPolicyId$/,
  /^DefaultCacheBehavior\.AllowedMethods\.(Quantity|Items\[\d+\])$/,
  /^DefaultCacheBehavior\.AllowedMethods\.CachedMethods\.(Quantity|Items\[\d+\])$/,
  /^CustomErrorResponses\.Quantity$/,
  /^CustomErrorResponses\.Items\[\d+\]\.(ErrorCode|ResponsePagePath|ResponseCode|ErrorCachingMinTTL)$/,
  /^ViewerCertificate\.(ACMCertificateArn|SSLSupportMethod|MinimumProtocolVersion)$/,
  /^Restrictions\.GeoRestriction\.RestrictionType$/,
];

// Every other live field, with the only value the template is safe for: empty, off, or (for
// the certificate) what ACMCertificateArn already sets.
const UNMODELLED: Record<string, unknown> = {
  'Origins.Items[0].CustomHeaders.Quantity': 0,
  'OriginGroups.Quantity': 0,
  'DefaultCacheBehavior.TrustedSigners.Enabled': false,
  'DefaultCacheBehavior.TrustedSigners.Quantity': 0,
  'DefaultCacheBehavior.TrustedKeyGroups.Enabled': false,
  'DefaultCacheBehavior.TrustedKeyGroups.Quantity': 0,
  'DefaultCacheBehavior.LambdaFunctionAssociations.Quantity': 0,
  'DefaultCacheBehavior.FunctionAssociations.Quantity': 0,
  'DefaultCacheBehavior.FieldLevelEncryptionId': '',
  'DefaultCacheBehavior.GrpcConfig.Enabled': false,
  'CacheBehaviors.Quantity': 0,
  'Logging.Enabled': false,
  'Logging.IncludeCookies': false,
  'Logging.Bucket': '',
  'Logging.Prefix': '',
  'ViewerCertificate.CloudFrontDefaultCertificate': false,
  'ViewerCertificate.Certificate': live.ViewerCertificate.ACMCertificateArn,
  'ViewerCertificate.CertificateSource': 'acm',
  'Restrictions.GeoRestriction.Quantity': 0,
  ContinuousDeploymentPolicyId: '',
};


/** The live config written the way AWS::CloudFront::Distribution expects it. */
function liveAsCloudFormation(): Record<string, unknown> {
  // Every live field is either modelled below (MODELLED) or must hold exactly the value listed
  // in UNMODELLED, so a field set in the console, or a new field AWS adds, fails here instead of
  // being reset by the next update (CloudFront replaces the whole config).
  const leaves: Record<string, unknown> = {};
  const walk = (x: any, p: string) => {
    if (Array.isArray(x)) {
      if (x.length === 0) leaves[p] = [];
      x.forEach((v, i) => walk(v, `${p}[${i}]`));
    } else if (x && typeof x === 'object') {
      if (Object.keys(x).length === 0) leaves[p] = {};
      for (const [k, v] of Object.entries(x)) walk(v, p ? `${p}.${k}` : k);
    } else {
      leaves[p] = x;
    }
  };
  walk(live, '');
  const unmodelled = Object.fromEntries(
    Object.entries(leaves).filter(([p]) => !MODELLED.some((re) => re.test(p)))
  );
  expect(unmodelled).toEqual(UNMODELLED);
  const d = live.DefaultCacheBehavior;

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
    Origins: items(live.Origins).map((o: any) => ({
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
    })),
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
    const expected: any = liveAsCloudFormation();
    // AWS's Managed-SecurityHeadersPolicy, the only kind the Free pricing plan accepts.
    expected.DefaultCacheBehavior.ResponseHeadersPolicyId = '67f7725c-6f97-4210-82d7-5512b31e9d03';
    expect(config).toEqual({ ...expected, ...INTENDED_CHANGES });
  });

  it('points the root and error responses at files the frontend build ships', () => {
    const config = distributions[0][1].Properties.DistributionConfig;
    const publicDir = path.join(__dirname, '../../frontend/public');
    for (const { ResponsePagePath } of config.CustomErrorResponses) {
      expect(fs.existsSync(path.join(publicDir, ResponsePagePath))).toBe(true);
    }
    expect(config.DefaultRootObject).toBe('index.html');
  });

  it('keeps the WAF web ACL, certificate and OAC that cdk.json names', () => {
    const context = JSON.parse(fs.readFileSync(path.join(__dirname, '../cdk.json'), 'utf8')).context;
    const config = distributions[0][1].Properties.DistributionConfig;
    expect(config.WebACLId).toBe(context.distributionWebAclArn);
    expect(config.ViewerCertificate.AcmCertificateArn).toBe(context.distributionCertificateArn);
    expect(config.Origins[0].OriginAccessControlId).toBe('E1J81458BA6GC3');
    expect(context.distributionId).toBe('E2GV3YO0H8G1TK');
  });

  it('creates no custom response headers policy (the Free pricing plan rejects them)', () => {
    const types = Object.values(template.Resources).map((r: any) => r.Type);
    expect(types).not.toContain('AWS::CloudFront::ResponseHeadersPolicy');
  });

  it('keeps the live Name tag', () => {
    expect(distributions[0][1].Properties.Tags).toEqual([
      { Key: 'Name', Value: 'Portfolio website aditya' },
    ]);
  });

  it('has an import mapping that names this resource and distribution', () => {
    const mapping = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../scripts/import-mapping.json'), 'utf8')
    );
    expect(mapping).toEqual({ [distributions[0][0]]: { Id: 'E2GV3YO0H8G1TK' } });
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
