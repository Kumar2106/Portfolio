import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect } from 'vitest';

// Search results and link previews come from static tags in the page; nothing else would
// notice if one broke. Lives here because CI runs these tests.
const frontend = path.join(__dirname, '../../frontend');
const html = fs.readFileSync(path.join(frontend, 'src/index.html'), 'utf8');
const site = 'https://aditya.weinventify.com/';

const meta = (name: string) =>
  html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`))?.[1];

describe('SEO and link preview tags', () => {
  it('names the live address as canonical', () => {
    expect(html).toContain(`<link rel="canonical" href="${site}">`);
    expect(meta('og:url')).toBe(site);
  });

  it('has one description, short enough for search results, used by every preview', () => {
    const description = meta('description')!;
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(meta('og:description')).toBe(description);
    expect(meta('twitter:description')).toBe(description);
  });

  it('points previews at an image the build ships, with its real size', () => {
    const image = meta('og:image')!;
    expect(image.startsWith(site)).toBe(true);
    expect(meta('twitter:image')).toBe(image);
    const png = fs.readFileSync(path.join(frontend, 'public', image.slice(site.length)));
    // Width and height sit at bytes 16-23 of a PNG.
    expect(png.readUInt32BE(16)).toBe(Number(meta('og:image:width')));
    expect(png.readUInt32BE(20)).toBe(Number(meta('og:image:height')));
  });

  it('carries valid Person structured data', () => {
    const [, json] = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)!;
    const person = JSON.parse(json);
    expect(person['@type']).toBe('Person');
    expect(person.url).toBe(site);
  });
});
