import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';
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

  // Run the real inline code (stripUrl ... posthog.init) against a stub posthog
  // and take the before_send it registers, so the production wiring is tested.
  // Extraction is in beforeAll so a reformat fails only this describe.
  let scrub: (e: any) => any;
  let initConfig: any;
  beforeAll(() => {
    const start = astro.indexOf('var stripUrl');
    const init = astro.indexOf('posthog.init(');
    const close = astro.indexOf('</script>', init);
    if (start < 0 || init < start || close < init) {
      throw new Error('posthog.astro inline script markers moved: update this test');
    }
    let captured: any;
    const stub = { init: (_key: string, cfg: any) => { captured = cfg; } };
    new Function('posthog', 'config', astro.slice(start, close))(stub, { apiKey: 'k' });
    if (typeof captured?.before_send !== 'function') throw new Error('before_send not registered');
    scrub = captured.before_send;
    initConfig = captured;
  });

  it('turns off heatmaps, performance (web vitals) and dead clicks, and masks text and attributes', () => {
    expect(initConfig.capture_heatmaps).toBe(false);
    expect(initConfig.capture_performance).toBe(false);
    expect(initConfig.capture_dead_clicks).toBe(false);
    expect(initConfig.mask_all_text).toBe(true);
    expect(initConfig.mask_all_element_attributes).toBe(true);
    expect(initConfig.autocapture).toBe(false);
    expect(initConfig.disable_session_recording).toBe(true);
  });

  it('strips the query and fragment from URLs nested in a web-vitals-shaped payload', () => {
    const q = 'https://x.test/model/?k5_1=7771234&b=2#frag';
    const out = scrub({
      event: '$web_vitals',
      properties: {
        $current_url: q,
        $web_vitals_LCP_event: {
          name: 'LCP',
          value: 1234.5,
          $current_url: q,
          navigationURL: q,
          attribution: { url: q, element: 'main', nested: [{ href: q }] },
        },
        $web_vitals_CLS_event: { pageUrl: [q] },
      },
    });
    const text = JSON.stringify(out);
    expect(text).not.toContain('7771234');
    expect(text).not.toContain('?');
    expect(text).not.toContain('#');
    expect(out.properties.$web_vitals_LCP_event.navigationURL).toBe('https://x.test/model/');
    expect(out.properties.$web_vitals_LCP_event.attribution.url).toBe('https://x.test/model/');
    expect(out.properties.$web_vitals_LCP_event.value).toBe(1234.5);
    expect(out.properties.$web_vitals_LCP_event.attribution.element).toBe('main');
  });

  it('strips URLs used as object keys in a heatmap-shaped payload', () => {
    const q = 'https://x.test/model/?k5_1=7771234#top';
    const out = scrub({
      event: '$$heatmap',
      properties: {
        $viewport_height: 800,
        $heatmap_data: { [q]: [{ x: 1, y: 2, target_fixed: false, type: 'click' }], '/combine/?a=7771234': [{ x: 3 }] },
      },
    });
    expect(Object.keys(out.properties.$heatmap_data).sort()).toEqual(['/combine/', 'https://x.test/model/']);
    expect(JSON.stringify(out)).not.toContain('7771234');
    expect(out.properties.$heatmap_data['https://x.test/model/']).toEqual([{ x: 1, y: 2, target_fixed: false, type: 'click' }]);
  });

  it('drops search-engine referrer keywords at any depth', () => {
    const out = scrub({
      event: '$pageview',
      properties: { ph_keyword: 'my numbers', $set: { $initial_ph_keyword: 'a' }, $set_once: { $session_entry_ph_keyword: 'b' }, ok: 1 },
    });
    expect(out.properties).toEqual({ $set: {}, $set_once: {}, ok: 1 });
  });

  it('before_send returns the event: with properties, without, and exception events', () => {
    const withProps = { event: '$pageview', properties: { $current_url: 'https://x.test/a?i=1' } };
    expect(scrub(withProps)).toBe(withProps);
    const bare = { event: 'e' };
    expect(scrub(bare)).toBe(bare);
    const exc = { event: '$exception', properties: { $exception_list: [{ type: 'Error', value: 'v' }] } };
    expect(scrub(exc)).toBe(exc);
  });

  it('scrubs exception frames and replaces message text with the error type', () => {
    const out = scrub({
      event: '$exception',
      properties: {
        $exception_message: 'Cannot convert 12345 to a BigInt',
        $exception_type: 'SyntaxError',
        $exception_list: [
          {
            type: 'SyntaxError',
            value: 'Cannot convert 12345 to a BigInt',
            mechanism: { handled: false },
            stacktrace: {
              type: 'raw',
              frames: [
                { filename: 'https://x.org/model/?students=1234#step-3', abs_path: 'https://x.org/model/?students=1234', function: 'f', lineno: 3, colno: 9 },
                { filename: '/_astro/app.js', function: '?', lineno: 1 },
              ],
            },
          },
          { type: 'TypeError', value: 'bad 99', stacktrace: { frames: [] } },
          { value: 'no type 7' },
        ],
      },
    });
    const p = out.properties;
    expect(p.$exception_message).toBe('SyntaxError');
    expect(p.$exception_list.map((e: any) => e.value)).toEqual(['SyntaxError', 'TypeError', 'Error']);
    expect(p.$exception_list[0].stacktrace.frames).toEqual([
      { filename: 'https://x.org/model/', abs_path: 'https://x.org/model/', function: 'f', lineno: 3, colno: 9 },
      { filename: '/_astro/app.js', function: '?', lineno: 1 },
    ]);
    expect(p.$exception_list[0].mechanism).toEqual({ handled: false });
    expect(p.$exception_type).toBe('SyntaxError');
  });

  it('scrubs every entry and every frame, not only the first', () => {
    const q = (n: number) => `https://x.org/m/?students=${n}#s`;
    const frame = (n: number) => ({ filename: q(n), abs_path: q(n), function: 'f' });
    const out = scrub({
      event: '$exception',
      properties: {
        $exception_list: [
          { type: 'A', value: 'v1', stacktrace: { frames: [frame(1), frame(2), frame(3)] } },
          { type: 'B', value: 'v2 777', stacktrace: { frames: [frame(4), frame(5)] } },
          { type: 'C', value: 'v3 888', stacktrace: { frames: [frame(6), frame(7)] } },
        ],
      },
    });
    const files = out.properties.$exception_list.flatMap((e: any) =>
      e.stacktrace.frames.flatMap((f: any) => [f.filename, f.abs_path]));
    expect(files).toHaveLength(14);
    expect(files.every((f: string) => f === 'https://x.org/m/')).toBe(true);
    expect(out.properties.$exception_list.map((e: any) => e.value)).toEqual(['A', 'B', 'C']);
  });

  it('uses "Error" when an exception event has a message but no list', () => {
    expect(scrub({ event: '$exception', properties: { $exception_message: 'x 1' } }).properties.$exception_message).toBe('Error');
  });

  it('leaves non-exception events untouched', () => {
    const e = { event: 'custom', properties: { note: 'a?b#c', value: 'Cannot convert 12345 to a BigInt', n: 3 } };
    const copy = JSON.parse(JSON.stringify(e));
    expect(scrub(e)).toEqual(copy);
  });

  it('strips every listed key with a query and fragment, top level and in $set_once', () => {
    for (const key of required) {
      const out = scrub({
        event: '$pageview',
        properties: { [key]: 'https://x.test/p?a=1#b', $set_once: { [key]: 'https://x.test/p?a=1#b' } },
      });
      expect([key, out.properties[key]]).toEqual([key, 'https://x.test/p']);
      expect([key, out.properties.$set_once[key]]).toEqual([key, 'https://x.test/p']);
    }
  });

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
