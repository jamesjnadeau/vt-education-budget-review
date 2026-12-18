import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { cfBeaconToken, CF_BEACON_TOKEN, posthogConfig } from './analytics.ts';

describe('posthogConfig', () => {
  const full = {
    PUBLIC_POSTHOG_ENABLED: '1',
    PUBLIC_POSTHOG_PROJECT_TOKEN: 'phc_test',
    PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com',
  };

  it('returns the key and host when enabled and fully configured', () => {
    expect(posthogConfig(full)).toEqual({
      apiKey: 'phc_test',
      apiHost: 'https://us.i.posthog.com',
      uiHost: 'https://us.posthog.com',
      defaults: '2026-08-30',
    });
  });

  it('returns null when the enable flag is unset, even with a token (local .env)', () => {
    expect(posthogConfig({ ...full, PUBLIC_POSTHOG_ENABLED: undefined })).toBeNull();
  });

  it('returns null for a truthy-but-not-"1" flag', () => {
    expect(posthogConfig({ ...full, PUBLIC_POSTHOG_ENABLED: 'true' })).toBeNull();
  });

  it('returns null when the token or host is missing or empty', () => {
    expect(posthogConfig({ ...full, PUBLIC_POSTHOG_PROJECT_TOKEN: undefined })).toBeNull();
    expect(posthogConfig({ ...full, PUBLIC_POSTHOG_HOST: '' })).toBeNull();
  });
});

describe('cfBeaconToken', () => {
  it('returns the beacon token when PUBLIC_CF_ANALYTICS is exactly "1"', () => {
    expect(cfBeaconToken({ PUBLIC_CF_ANALYTICS: '1' })).toBe(CF_BEACON_TOKEN);
  });

  it('returns null when the flag is unset', () => {
    expect(cfBeaconToken({})).toBeNull();
  });

  it('returns null when the flag is undefined', () => {
    expect(cfBeaconToken({ PUBLIC_CF_ANALYTICS: undefined })).toBeNull();
  });

  it('returns null for the string "0"', () => {
    expect(cfBeaconToken({ PUBLIC_CF_ANALYTICS: '0' })).toBeNull();
  });

  it('returns null for the empty string', () => {
    expect(cfBeaconToken({ PUBLIC_CF_ANALYTICS: '' })).toBeNull();
  });

  it('returns null for a truthy-but-not-"1" value like "true"', () => {
    expect(cfBeaconToken({ PUBLIC_CF_ANALYTICS: 'true' })).toBeNull();
  });

  it('exposes the exact public token', () => {
    expect(CF_BEACON_TOKEN).toBe('da8000ca451b4497b086e6a9c38b2f41');
  });
});

describe('posthog.astro URL scrubbing', () => {
  const astro = readFileSync(fileURLToPath(new URL('../components/posthog.astro', import.meta.url)), 'utf8');

  // Evidence: posthog-js array.js (defaults 2026-08-30) attaches these URL-bearing
  // properties: $current_url, $referrer, $pathname, $host, $referring_domain,
  // $prev_pageview_pathname, $initial_* copies (current_url, referrer, pathname,
  // host, referring_domain) in $set_once/$set, and $session_entry_* (url, pathname,
  // referrer, referring_domain, host), plus $external_click_url (autocapture).
  const required = [
    '$current_url', '$pathname', '$host', '$referrer', '$referring_domain',
    '$prev_pageview_pathname',
    '$initial_current_url', '$initial_pathname', '$initial_host', '$initial_referrer', '$initial_referring_domain',
    '$session_entry_url', '$session_entry_current_url', '$session_entry_pathname', '$session_entry_host',
    '$session_entry_referrer', '$session_entry_referring_domain',
    '$external_click_url',
  ];

  const urlPropsSrc = /var urlProps = \[([^\]]*)\]/.exec(astro)?.[1] ?? '';
  const listed = [...urlPropsSrc.matchAll(/'([^']+)'/g)].map((m) => m[1]);

  it('lists every URL-bearing PostHog property in urlProps', () => {
    expect(listed).toEqual(expect.arrayContaining(required));
  });

  it('runs the scrub from before_send', () => {
    expect(astro).toMatch(/before_send:\s*function \(event\)\s*\{[^}]*scrubProperties/);
  });

  // Run the real inline code (stripUrl, urlProps, scrubProperties) in isolation.
  const start = astro.indexOf('var stripUrl');
  const end = astro.indexOf('posthog.init(');
  const scrub = new Function(`${astro.slice(start, end)}\nreturn scrubProperties;`)() as (e: any) => any;

  it('strips query and fragment from top-level URL properties, keeps pathname-only', () => {
    const out = scrub({
      event: '$pageview',
      properties: {
        $current_url: 'https://x.test/a/b?income=123#step',
        $pathname: '/a/b?income=123',
        $referrer: 'https://x.test/c?x=1',
        $prev_pageview_pathname: '/a/b?q=9',
        $session_entry_url: 'https://x.test/a?z=1#f',
        $initial_current_url: 'https://x.test/a?z=1',
        $host: 'x.test',
        custom: 'keep?this#too',
        $prev_pageview_last_content: 42,
        $referring_domain: null,
      },
    });
    expect(out.properties).toEqual({
      $current_url: 'https://x.test/a/b',
      $pathname: '/a/b',
      $referrer: 'https://x.test/c',
      $prev_pageview_pathname: '/a/b',
      $session_entry_url: 'https://x.test/a',
      $initial_current_url: 'https://x.test/a',
      $host: 'x.test',
      custom: 'keep?this#too',
      $prev_pageview_last_content: 42,
      $referring_domain: null,
    });
  });

  it('strips the same properties inside nested $set and $set_once, in event and properties', () => {
    const out = scrub({
      event: '$pageview',
      $set: { $current_url: 'https://x.test/a?i=1', name: 'n?x' },
      $set_once: { $initial_current_url: 'https://x.test/a?i=1#h', $initial_referrer: 'https://r.test/p?q=1' },
      properties: {
        $current_url: 'https://x.test/a?i=1',
        $set: { $referrer: 'https://r.test/?q=1' },
        $set_once: { $initial_pathname: '/a?i=1', $initial_current_url: 'https://x.test/a?i=1' },
      },
    });
    expect(out.$set).toEqual({ $current_url: 'https://x.test/a', name: 'n?x' });
    expect(out.$set_once).toEqual({ $initial_current_url: 'https://x.test/a', $initial_referrer: 'https://r.test/p' });
    expect(out.properties.$set).toEqual({ $referrer: 'https://r.test/' });
    expect(out.properties.$set_once).toEqual({ $initial_pathname: '/a', $initial_current_url: 'https://x.test/a' });
  });

  it('tolerates missing or non-object events and non-object $set', () => {
    expect(scrub(null)).toBeNull();
    expect(scrub({ event: 'e' })).toEqual({ event: 'e' });
    expect(scrub({ event: 'e', properties: { $set: 'str', $set_once: null } }).properties).toEqual({ $set: 'str', $set_once: null });
  });
});
