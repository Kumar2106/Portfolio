import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { aws_cloudfront as cloudfront } from 'aws-cdk-lib';
import { Construct } from 'constructs';

/** Where the contact form posts in production (frontend/src/app/sections/contact/contact.ts). */
export const CONTACT_API_ORIGIN = 'https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com';

const INDEX_HTML = path.join(__dirname, '../../frontend/src/index.html');

/** CSP hashes of the inline scripts in index.html, so an edit there can't leave them stale. */
function inlineScriptHashes(): string[] {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  // Comments are matched too, so that a script mentioned or commented out in one is skipped.
  return [...html.matchAll(/<!--[\s\S]*?-->|<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .filter(([, body]) => body !== undefined)
    .map(([, body]) => `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`);
}

export function contentSecurityPolicy(): string {
  return [
    "default-src 'self'",
    ['script-src', "'self'", ...inlineScriptHashes()].join(' '),
    // 'unsafe-inline' for styles: Angular adds <style> elements at runtime and the templates use
    // style="" attributes; a static site has no per-request nonce to give them.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    `connect-src 'self' ${CONTACT_API_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Security headers CloudFront adds to every response (review item #2). */
export function securityHeadersPolicy(scope: Construct, id: string): cloudfront.ResponseHeadersPolicy {
  return new cloudfront.ResponseHeadersPolicy(scope, id, {
    // Policy names are unique per account.
    responseHeadersPolicyName: `${cdk.Stack.of(scope).stackName}-security-headers`,
    comment: 'Security headers for the portfolio site',
    securityHeadersBehavior: {
      contentSecurityPolicy: { contentSecurityPolicy: contentSecurityPolicy(), override: true },
      // This host only: no includeSubDomains or preload.
      strictTransportSecurity: {
        accessControlMaxAge: cdk.Duration.days(365),
        includeSubdomains: false,
        override: true,
      },
      contentTypeOptions: { override: true },
      frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
      referrerPolicy: {
        referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
        override: true,
      },
    },
    customHeadersBehavior: {
      customHeaders: [
        {
          header: 'Permissions-Policy',
          value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          override: true,
        },
      ],
    },
  });
}
