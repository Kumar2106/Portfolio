import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import * as fs from 'node:fs';
import * as path from 'node:path';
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

/** `aws s3 sync` filtering: every --exclude, then every --include, and the last match wins. */
function isSynced(key: string, exclude: string[] = [], include: string[] = []): boolean {
  const matches = (pattern: string) =>
    new RegExp(
      `^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`
    ).test(key);
  return include.some(matches) || !exclude.some(matches);
}

describe.each([
  [
    'reused bucket',
    false,
    {
      existingBucketName: 'kumar-aditya-portfolio',
      existingDistributionId: 'E2GV3YO0H8G1TK',
      existingDistributionDomainName: 'd1up7aq7s8u9o9.cloudfront.net',
    },
  ],
  ['new bucket', true, {}],
])('Cache-Control of deployed files (%s)', (_name, prune, stackProps) => {
  const stack = new PortfolioStack(new cdk.App(), 'PortfolioCacheStack', {
    ...stackProps,
    synthesizer: new cdk.DefaultStackSynthesizer({ qualifier: 'portfolio' }),
  });
  const deployments = Object.entries(
    Template.fromStack(stack).findResources('Custom::CDKBucketDeployment')
  );
  const byCacheControl = (value: string) => {
    const found = deployments.filter(
      ([, d]) => d.Properties.SystemMetadata?.['cache-control'] === value
    );
    expect(found).toHaveLength(1);
    const [logicalId, resource] = found[0];
    return { logicalId, resource, props: resource.Properties };
  };
  const hashed = byCacheControl('public, max-age=31536000, immutable');
  const pages = byCacheControl('no-cache');

  const dist = path.join(__dirname, '../../frontend/dist/portfolio-app/browser');
  const built = (fs.readdirSync(dist, { recursive: true }) as string[])
    .filter((key) => fs.statSync(path.join(dist, key)).isFile())
    .map((key) => key.split(path.sep).join('/'));

  const scopeOf = (key: string) =>
    [hashed, pages].filter((d) => isSynced(key, d.props.Exclude, d.props.Include));

  it('caches content-hashed files for a year', () => {
    const immutable = built.filter((key) => scopeOf(key).includes(hashed));
    expect(immutable).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^main-.+\.js$/),
        expect.stringMatching(/^styles-.+\.css$/),
        expect.stringMatching(/^media\/.+\.woff2$/),
      ])
    );
    for (const key of immutable) {
      expect(key).toMatch(/-[A-Z0-9]{8}\.[a-z0-9]+$/);
    }
    // Lazy chunks and other url() assets, which this build does not have yet
    for (const key of ['chunk-AB12CD34.js', 'media/photo-AB12CD34.png']) {
      expect(scopeOf(key)).toEqual([hashed]);
    }
  });

  it('never caches index.html or other unhashed files', () => {
    for (const key of ['index.html', '404.html', '404.css', 'robots.txt', 'sitemap.xml', 'og-image.png']) {
      expect(built).toContain(key);
      expect(scopeOf(key)).toEqual([pages]);
    }
  });

  it('puts every file, including stale ones, in exactly one deployment so prune is safe', () => {
    for (const key of [...built, 'main-OLDHASH0.js', 'media/old-OLDHASH0.woff2', 'old-page.html']) {
      expect(scopeOf(key)).toHaveLength(1);
    }
    for (const { props } of [hashed, pages]) {
      expect(props.Prune).toBe(prune);
    }
  });

  it('uploads hashed files first and invalidates only after both', () => {
    expect(pages.resource.DependsOn).toContain(hashed.logicalId);
    expect(hashed.props.DistributionId).toBeUndefined();
    expect(pages.props.DistributionPaths).toEqual(['/*']);
  });
});
