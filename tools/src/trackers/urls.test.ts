import { describe, expect, it } from 'vitest';
import { isPrivateAddress, isPublicHostname, normalizeUrl, urlsAddedBy } from './urls.ts';

describe('normalizeUrl', () => {
  it.each([
    ['https://EXAMPLE.org/a/#x', 'https://example.org/a'],
    ['https://example.org/', 'https://example.org'],
    ['https://example.org', 'https://example.org'],
    ['https://example.org/a?x=1&y=2', 'https://example.org/a?x=1&y=2'],
    ['https://grcsu.org/act-170-school-transformation/#', 'https://grcsu.org/act-170-school-transformation'],
    ['http://example.org:8080/a/', 'http://example.org:8080/a'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it('leaves text that is not a URL alone, trimmed', () => {
    expect(normalizeUrl('  not a url ')).toBe('not a url');
  });
});

describe('urlsAddedBy', () => {
  it('returns only new http(s) link targets and autolinks, normalized and unique', () => {
    const before = 'See [old](https://example.org/old) and [kept](https://example.org/kept/).';
    const after =
      'See [kept](https://example.org/kept) and [new](https://EXAMPLE.org/new/) and [again](https://example.org/new) ' +
      'and <https://example.org/auto> and [mail](mailto:a@example.org) and [call](tel:+18025551234) and [page](/groupings/3/).';
    expect(urlsAddedBy(before, after).sort()).toEqual(['https://example.org/auto', 'https://example.org/new']);
  });

  it('keeps a URL with balanced parentheses whole', () => {
    expect(urlsAddedBy('', '[w](https://example.org/Foo_(bar))')).toEqual(['https://example.org/Foo_(bar)']);
  });

  it('returns nothing when nothing was added', () => {
    expect(urlsAddedBy('[a](https://example.org/a)', '[a](https://example.org/a)')).toEqual([]);
  });
});

describe('urlsAddedBy: every address the page would link counts as added', () => {
  it('finds bare, uppercase-scheme and autolinked addresses', () => {
    expect(urlsAddedBy('', 'See https://evil.example/x for more.')).toEqual(['https://evil.example/x']);
    expect(urlsAddedBy('', '[x](HTTPS://Evil.example/p)')).toEqual(['https://evil.example/p']);
    expect(urlsAddedBy('', 'at <https://a.example/q>.')).toEqual(['https://a.example/q']);
    expect(urlsAddedBy('', '[x](https://a.example/p_(1)) and https://b.example.')).toEqual(['https://a.example/p_(1)', 'https://b.example']);
  });
  it('does not count an address that was already there', () => {
    expect(urlsAddedBy('https://a.example/x', '[x](https://a.example/x/)')).toEqual([]);
  });
});

describe('isPublicHostname', () => {
  it.each(['localhost', 'a.localhost', 'printer.local', 'db.internal', 'intranet', '127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '[::1]', '::1'])(
    'rejects %s',
    (host) => expect(isPublicHostname(host)).toBe(false),
  );
  it.each(['example.org', 'www.ewsd.org', 'education.vermont.gov', '8.8.8.8'])('accepts %s', (host) => expect(isPublicHostname(host)).toBe(true));
});

describe('isPrivateAddress', () => {
  it.each(['::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', '::ffff:10.0.0.1', 'ff02::1', '10.0.0.1', 'not an address'])('%s is not public', (a) => expect(isPrivateAddress(a)).toBe(true));
  it.each(['2606:4700:10::6814:1a88', '2a00:1450:4001::200e', '104.20.26.136'])('%s is public', (a) => expect(isPrivateAddress(a)).toBe(false));
});
