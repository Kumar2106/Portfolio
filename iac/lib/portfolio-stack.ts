import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import {
  aws_s3 as s3,
  aws_iam as iam,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_s3_deployment as s3deploy,
  aws_certificatemanager as acm,
  aws_route53 as route53,
  aws_route53_targets as targets,
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { LIVE, LiveDistribution } from './live-distribution';

/**
 * Build output whose file name carries a content hash (Angular's `outputHashing: all`), as
 * `aws s3 sync` filter patterns. A changed file gets a new name, so these can be cached for good.
 * Anything that doesn't match, including every file copied from frontend/public, is revalidated.
 */
const HASH = '-' + '[A-Z0-9]'.repeat(8);
export const HASHED_ASSET_PATTERNS = [`*${HASH}.js`, `*${HASH}.css`, `media/*${HASH}.*`];

export interface PortfolioStackProps extends cdk.StackProps {
  /** Optional custom domain name (e.g. aditya.weinventify.com) */
  readonly domainName?: string;
  /** Optional ACM certificate ARN in us-east-1 for custom domain */
  readonly certificateArn?: string;
  /** Optional Route 53 Hosted Zone ID to create DNS alias records */
  readonly hostedZoneId?: string;
  /** Optional existing S3 bucket name to reuse (e.g. kumar-aditya-portfolio) */
  readonly existingBucketName?: string;
  /** Optional existing CloudFront distribution ID to reuse (e.g. E2GV3YO0H8G1TK) */
  readonly existingDistributionId?: string;
  /** Existing CloudFront distribution domain name; required with existingDistributionId (e.g. d111111abcdef8.cloudfront.net) */
  readonly existingDistributionDomainName?: string;
  /**
   * Only for throwaway dev stacks: delete the bucket and its objects with the stack.
   * Default false: the bucket and its objects are retained when the stack is deleted or the bucket is replaced.
   */
  readonly ephemeralBucket?: boolean;
}

export class PortfolioStack extends cdk.Stack {
  public readonly bucket: s3.IBucket;
  public readonly distribution: cloudfront.IDistribution;

  constructor(scope: Construct, id: string, props?: PortfolioStackProps) {
    super(scope, id, props);

    iam.PermissionsBoundary.of(this).apply(
      iam.ManagedPolicy.fromManagedPolicyName(
        this,
        'ResourceBoundary',
        'PortfolioCdkResourceBoundary'
      )
    );

    if (props?.ephemeralBucket && props?.existingBucketName) {
      throw new Error('ephemeralBucket cannot be used with an existing bucket');
    }

    if (props?.existingBucketName && props?.existingDistributionId) {
      if (!props.existingDistributionDomainName) {
        throw new Error('existingDistributionDomainName is required when reusing an existing distribution');
      }

      // 1. Reuse existing live S3 bucket and CloudFront distribution
      this.bucket = s3.Bucket.fromBucketName(
        this,
        'PortfolioFrontendBucket',
        props.existingBucketName
      );

      // The hand-made distribution is imported into this stack (review item #1) as an exact copy
      // of its live config. The template models that one distribution, so refuse any other.
      if (
        props.existingDistributionId !== LIVE.distributionId ||
        props.existingDistributionDomainName !== LIVE.domainName
      ) {
        throw new Error(
          `existingDistributionId/existingDistributionDomainName must be ${LIVE.distributionId}/${LIVE.domainName}, ` +
            'the distribution modelled in lib/live-distribution.ts'
        );
      }
      new LiveDistribution(this, 'LiveDistribution');

      this.distribution = cloudfront.Distribution.fromDistributionAttributes(
        this,
        'PortfolioDistribution',
        {
          distributionId: props.existingDistributionId,
          domainName: props.existingDistributionDomainName,
        }
      );
    } else {
      // 1. Private S3 Origin Bucket (Blocked public access, SSL enforced)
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

      // 2. Custom Domain & Certificate Setup (Optional)
      if (Boolean(props?.domainName) !== Boolean(props?.certificateArn)) {
        throw new Error('domainName and certificateArn must be set together');
      }
      if (props?.hostedZoneId && !props?.domainName) {
        throw new Error('hostedZoneId requires domainName and certificateArn');
      }

      let certificate: acm.ICertificate | undefined;
      let domainNames: string[] | undefined;

      if (props?.domainName && props?.certificateArn) {
        domainNames = [props.domainName];
        certificate = acm.Certificate.fromCertificateArn(
          this,
          'SiteCertificate',
          props.certificateArn
        );
      }

      // 3. CloudFront CDN Distribution with Origin Access Control (OAC) & SPA Error Routing
      this.distribution = new cloudfront.Distribution(this, 'PortfolioDistribution', {
        comment: 'CloudFront CDN distribution for Kumar Aditya Portfolio',
        defaultRootObject: 'index.html',
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(this.bucket as s3.Bucket),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
          compress: true,
        },
        errorResponses: [
          // SPA Routing: Redirect 403 / 404 to /index.html with HTTP 200
          {
            httpStatus: 403,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.seconds(10),
          },
          {
            httpStatus: 404,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.seconds(10),
          },
        ],
        minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
        certificate,
        domainNames,
      });

      // 4. Route 53 DNS Alias Records (Optional)
      if (props?.domainName && props?.hostedZoneId) {
        // Extract root apex zone name from subdomain (e.g. aditya.weinventify.com -> weinventify.com)
        const domainParts = props.domainName.split('.');
        const apexZoneName = domainParts.slice(-2).join('.');

        const hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'SiteHostedZone', {
          hostedZoneId: props.hostedZoneId,
          zoneName: apexZoneName,
        });

        new route53.ARecord(this, 'SiteAliasRecord', {
          zone: hostedZone,
          recordName: props.domainName,
          target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution as cloudfront.Distribution)),
        });

        new route53.AaaaRecord(this, 'SiteAaaaAliasRecord', {
          zone: hostedZone,
          recordName: props.domainName,
          target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution as cloudfront.Distribution)),
        });
      }
    }

    // 5. Automated S3 Asset Deployment (if frontend production bundle is built)
    const frontendDistPath = path.join(__dirname, '../../frontend/dist/portfolio-app/browser');
    if (fs.existsSync(frontendDistPath)) {
      // Two deployments, one per Cache-Control value. Their filters are exact opposites, and
      // `sync --delete` honours filters, so pruning in one never deletes the other's files.
      const shared = {
        sources: [s3deploy.Source.asset(frontendDistPath)],
        destinationBucket: this.bucket,
        // Deleting the stack must never delete the site's files
        retainOnDelete: true,
        prune: !props?.existingBucketName,
      };

      const hashedAssets = new s3deploy.BucketDeployment(this, 'DeployHashedAssets', {
        ...shared,
        exclude: ['*'],
        include: HASHED_ASSET_PATTERNS,
        cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      });

      // index.html and the other unhashed files. Keeps the original construct id.
      const pages = new s3deploy.BucketDeployment(this, 'DeployFrontendAssets', {
        ...shared,
        exclude: HASHED_ASSET_PATTERNS,
        cacheControl: [s3deploy.CacheControl.noCache()],
        distribution: this.distribution,
        distributionPaths: ['/*'],
      });
      // The new index.html must not go live before the files it points to
      pages.node.addDependency(hashedAssets);
    }

    // 6. CloudFormation Stack Outputs
    new cdk.CfnOutput(this, 'BucketName', {
      value: this.bucket.bucketName,
      description: 'Name of the private S3 origin bucket',
      exportName: `${this.stackName}-BucketName`,
    });

    new cdk.CfnOutput(this, 'DistributionId', {
      value: this.distribution.distributionId,
      description: 'CloudFront distribution ID',
      exportName: `${this.stackName}-DistributionId`,
    });

    new cdk.CfnOutput(this, 'DistributionDomainName', {
      value: this.distribution.distributionDomainName,
      description: 'CloudFront distribution domain URL',
      exportName: `${this.stackName}-DistributionDomainName`,
    });

    new cdk.CfnOutput(this, 'SiteUrl', {
      value: props?.domainName
        ? `https://${props.domainName}`
        : `https://${this.distribution.distributionDomainName}`,
      description: 'Portfolio site URL',
    });
  }
}
