import * as cdk from 'aws-cdk-lib';
import { aws_cloudfront as cloudfront } from 'aws-cdk-lib';
import { Construct } from 'constructs';

/**
 * The site's CloudFront distribution E2GV3YO0H8G1TK. It was made by hand in the console and
 * imported into PortfolioStack with `cdk import` (review item #1; docs in iac/README.md).
 *
 * CloudFront replaces the whole config on every update, so this must keep matching the live
 * distribution: a field left out here goes back to its default on the next deploy (a missing
 * webAclId would detach the WAF). test/fixtures/live-distribution-config.json holds the live
 * config at import time; test/live-distribution.test.ts fails on any difference that is not
 * listed in its INTENDED_CHANGES.
 */
export const LIVE = {
  distributionId: 'E2GV3YO0H8G1TK',
  domainName: 'd1up7aq7s8u9o9.cloudfront.net',
  alias: 'aditya.weinventify.com',
  certificateArn:
    'arn:aws:acm:us-east-1:891377078590:certificate/9255fc70-ef4f-4797-9a76-480ddfc1c4f0',
  webAclArn:
    'arn:aws:wafv2:us-east-1:891377078590:global/webacl/CreatedByCloudFront-551398eb/7115e0ac-1093-4a8b-b18f-dca2c198ebd1',
  originId: 'kumar-aditya-portfolio.s3.us-east-1.amazonaws.com-mq6whdnh1qd',
  originDomainName: 'kumar-aditya-portfolio.s3.us-east-1.amazonaws.com',
  originAccessControlId: 'E1J81458BA6GC3',
  // Managed-CachingOptimized
  cachePolicyId: '658327ea-f89d-4fab-a63d-7e88639e58f6',
  // Managed-SecurityHeadersPolicy. The distribution is on CloudFront's Free pricing plan, which
  // rejects custom response headers policies; the CSP is a <meta> tag in frontend/src/index.html.
  responseHeadersPolicyId: '67f7725c-6f97-4210-82d7-5512b31e9d03',
} as const;

export class LiveDistribution extends Construct {
  public readonly cfn: cloudfront.CfnDistribution;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.cfn = new cloudfront.CfnDistribution(this, 'Resource', {
      distributionConfig: {
        aliases: [LIVE.alias],
        comment: '',
        // Without this, '/' reaches S3 as an empty key and is served by the error rule.
        defaultRootObject: 'index.html',
        enabled: true,
        httpVersion: 'http2',
        ipv6Enabled: true,
        priceClass: 'PriceClass_All',
        webAclId: LIVE.webAclArn,
        staging: false,
        origins: [
          {
            id: LIVE.originId,
            domainName: LIVE.originDomainName,
            originPath: '',
            originAccessControlId: LIVE.originAccessControlId,
            s3OriginConfig: { originAccessIdentity: '', originReadTimeout: 30 },
            connectionAttempts: 3,
            connectionTimeout: 10,
            originShield: { enabled: false },
          },
        ],
        defaultCacheBehavior: {
          targetOriginId: LIVE.originId,
          viewerProtocolPolicy: 'redirect-to-https',
          allowedMethods: ['HEAD', 'GET'],
          cachedMethods: ['HEAD', 'GET'],
          compress: true,
          cachePolicyId: LIVE.cachePolicyId,
          responseHeadersPolicyId: LIVE.responseHeadersPolicyId,
          smoothStreaming: false,
        },
        // A missing key comes back from S3 as 403, not 404: CloudFront has no s3:ListBucket.
        // CloudFront's own 403s (a method other than GET/HEAD, or a WAF block) get the same page.
        customErrorResponses: [
          { errorCode: 403, responseCode: 404, responsePagePath: '/404.html', errorCachingMinTtl: 60 },
        ],
        viewerCertificate: {
          acmCertificateArn: LIVE.certificateArn,
          sslSupportMethod: 'sni-only',
          minimumProtocolVersion: 'TLSv1.2_2021',
        },
        restrictions: { geoRestriction: { restrictionType: 'none' } },
        // Logging: disabled on the live distribution, so the property is omitted.
      },
      tags: [{ key: 'Name', value: 'Portfolio website aditya' }],
    });

    // DeletionPolicy + UpdateReplacePolicy = Retain: required by resource import, and
    // keeps the live site if the stack is ever deleted or the resource replaced.
    this.cfn.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);
    // Pin the logical ID so a later refactor (moving the construct) can never turn into a replacement.
    this.cfn.overrideLogicalId('PortfolioLiveDistribution');
  }
}
