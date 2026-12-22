import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect } from 'vitest';

// The CSP is a <meta> tag in the page, so these read the frontend sources.
const read = (p: string) => fs.readFileSync(path.join(__dirname, '../../frontend', p), 'utf8');
const html = read('src/index.html');
const meta = /<meta http-equiv="Content-Security-Policy"\s+content="([^"]*)">/;
const csp = html.match(meta)![1];
const directive = (name: string) =>
  csp.split('; ').find((d) => d.startsWith(`${name} `))!.split(' ').slice(1);

describe('Content-Security-Policy meta tag', () => {
  it('comes before every script and stylesheet, which it would otherwise not cover', () => {
    const at = html.search(meta);
    expect(at).toBeLessThan(html.indexOf('<script>'));
    expect(at).toBeLessThan(html.indexOf('<link'));
  });

  it('allows exactly the inline scripts in the page, by hash', () => {
    const scripts = [...html.matchAll(/<!--[\s\S]*?-->|<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
      .filter(([, body]) => body !== undefined)
      .map(([, body]) => `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`);
    expect(directive('script-src')).toEqual(["'self'", ...scripts]);
  });

  // Both make the built page carry inline code that no hash covers, so the browser would block it.
  it('keeps the built page free of inline code the hash does not cover', () => {
    const [project] = Object.values<any>(JSON.parse(read('angular.json')).projects);
    expect(project.architect.build.configurations.production.optimization.styles.inlineCritical).toBe(false);
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  it('allows the API the contact form posts to', () => {
    const [, origin] = read('src/environments/environment.ts').match(/'(https:\/\/[^/']+)\/prod\/contact'/)!;
    expect(directive('connect-src')).toContain(origin);
  });

  it('serves the fonts from the site itself, with no third-party font origin', () => {
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(directive('font-src')).toEqual(["'self'"]);
    expect(directive('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    // Only tracked sources are read here; the frontend build fails if a font file is missing.
    const fonts = [...read('src/styles.css').matchAll(/url\('\.\.\/node_modules\/[^']+\.woff2'\)/g)];
    expect(fonts.length).toBe(3);
  });
});
