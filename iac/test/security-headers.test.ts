import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { PortfolioStack } from '../lib/portfolio-stack.ts';
import { CONTACT_API_ORIGIN, contentSecurityPolicy } from '../lib/security-headers.ts';

const frontend = path.join(__dirname, '../../frontend');
const read = (p: string) => fs.readFileSync(path.join(frontend, p), 'utf8');

const directive = (name: string) =>
  contentSecurityPolicy()
    .split('; ')
    .find((d) => d.startsWith(`${name} `))!
    .split(' ')
    .slice(1);

describe('Security headers', () => {
  it('allows exactly the inline theme script, by hash, and no other inline script', () => {
    const [, script] = read('src/index.html').match(/\n\s*<script>([\s\S]*?)<\/script>/)!;
    const hash = crypto.createHash('sha256').update(script, 'utf8').digest('base64');
    expect(directive('script-src')).toEqual(["'self'", `'sha256-${hash}'`]);
  });

  // Both make the built page carry inline code that no hash covers, so the browser would block it.
  it('keeps the built page free of inline code the hash does not cover', () => {
    const angular = JSON.parse(read('angular.json'));
    const [project] = Object.values<any>(angular.projects);
    const { optimization } = project.architect.build.configurations.production;
    expect(optimization.styles.inlineCritical).toBe(false);
    expect(read('src/index.html')).not.toMatch(/\son[a-z]+\s*=/i);
  });

  it('allows the API the contact form posts to', () => {
    expect(read('src/app/sections/contact/contact.ts')).toContain(`'${CONTACT_API_ORIGIN}/prod/contact'`);
    expect(directive('connect-src')).toContain(CONTACT_API_ORIGIN);
  });

  it('allows the font stylesheet and font files the page uses', () => {
    expect(read('src/index.html')).toContain('https://fonts.googleapis.com/css2');
    expect(directive('style-src')).toContain('https://fonts.googleapis.com');
    expect(directive('font-src')).toContain('https://fonts.gstatic.com');
  });

  it.each([
    ['the imported distribution', {
      domainName: 'aditya.weinventify.com',
      existingBucketName: 'kumar-aditya-portfolio',
      existingDistributionId: 'E2GV3YO0H8G1TK',
      existingDistributionDomainName: 'd1up7aq7s8u9o9.cloudfront.net',
    }],
    ['a distribution the stack creates', {}],
  ])('attaches the policy to %s', (_name, props) => {
    const template = Template.fromStack(new PortfolioStack(new cdk.App(), 'PortfolioStack', props));
    const policies = template.findResources('AWS::CloudFront::ResponseHeadersPolicy');
    expect(Object.keys(policies)).toHaveLength(1);
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: {
        DefaultCacheBehavior: { ResponseHeadersPolicyId: { Ref: Object.keys(policies)[0] } },
      },
    });
  });
});
