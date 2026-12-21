import { describe, expect, it } from 'vitest';

import { extractLinks } from './links.ts';

const BASE = 'https://education.vermont.gov/accountability-data/vermont-education-dashboard';

describe('extractLinks', () => {
  it('resolves relative and root-relative links against the page address', () => {
    const html = '<a href="/documents/a.csv">A</a> <a href="ved-staff-information">Staff</a> <a href="../x.pdf">X</a>';
    expect(extractLinks(html, BASE).map((l) => l.href)).toEqual([
      'https://education.vermont.gov/documents/a.csv',
      'https://education.vermont.gov/accountability-data/ved-staff-information',
      'https://education.vermont.gov/x.pdf',
    ]);
  });

  it('keeps the link text, with tags stripped and whitespace collapsed', () => {
    const html = '<a href="/f.zip">  Download <b>the\n full</b>   dataset </a>';
    expect(extractLinks(html, BASE)).toEqual([{ href: 'https://education.vermont.gov/f.zip', text: 'Download the full dataset' }]);
  });

  it('collapses a repeated address to one entry, keeping the first text', () => {
    const html = '<a href="/f.zip">First</a><a href="/f.zip#top">Second</a><a href="/f.zip">Third</a>';
    expect(extractLinks(html, BASE)).toEqual([{ href: 'https://education.vermont.gov/f.zip', text: 'First' }]);
  });

  it('accepts single-quoted and unquoted addresses, and any case for the tag and attribute', () => {
    const html = "<A HREF='/one.pdf'>One</A><a class=x href=/two.pdf>Two</a>";
    expect(extractLinks(html, BASE).map((l) => l.href)).toEqual([
      'https://education.vermont.gov/one.pdf',
      'https://education.vermont.gov/two.pdf',
    ]);
  });

  it('decodes &amp; in an address', () => {
    const html = '<a href="/d?a=1&amp;b=2">D</a>';
    expect(extractLinks(html, BASE)[0]?.href).toBe('https://education.vermont.gov/d?a=1&b=2');
  });

  it('drops mailto, tel, javascript and in-page links, and links it cannot parse', () => {
    const html = '<a href="mailto:a@b.c">m</a><a href="tel:802">t</a><a href="javascript:void(0)">j</a><a href="#top">h</a><a href="http://[bad">b</a><a href="/ok.pdf">ok</a>';
    expect(extractLinks(html, BASE).map((l) => l.href)).toEqual(['https://education.vermont.gov/ok.pdf']);
  });

  it('lists a link to another site as it is; the CLI refuses to fetch it', () => {
    const [link] = extractLinks('<a href="https://example.com/x.csv">Out</a>', BASE);
    expect(link).toEqual({ href: 'https://example.com/x.csv', text: 'Out' });
  });
});
