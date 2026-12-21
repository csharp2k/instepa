import { describe, expect, it } from 'vitest';
import { LOCALES, SUPPORTED_LANGS, direction, formatDate, formatMoney, formatNumber, formatTimeLabel, isRTL, makeT, resolveLang } from '../src/i18n';
import { en } from '../src/i18n/en';
import { activityDeepLink, activityWebLink, hostDeepLink, hostWebLink, parseDeepLink } from '../src/links';
import { activityLandingHtml, hostLandingHtml } from '../server/landing';
import { ACTIVITIES } from '../src/data';
import { createApp } from '../server/app';
import type { AddressInfo } from 'node:net';

describe('localization', () => {
  it('every locale has exactly the English keys, non-empty', () => {
    const keys = Object.keys(en).sort();
    for (const lang of SUPPORTED_LANGS) {
      expect(Object.keys(LOCALES[lang]).sort()).toEqual(keys);
      for (const k of keys) expect(LOCALES[lang][k as keyof typeof en].trim().length).toBeGreaterThan(0);
    }
    expect(SUPPORTED_LANGS).toEqual(['en', 'es', 'zh', 'ja', 'fr', 'ar']);
  });
  it('placeholders match English in every locale', () => {
    const ph = (s: string) => (s.match(/\{(\w+)\}/g) ?? []).sort();
    for (const lang of SUPPORTED_LANGS)
      for (const k of Object.keys(en) as (keyof typeof en)[])
        expect(ph(LOCALES[lang][k]), `${lang}:${k}`).toEqual(ph(en[k]));
  });
  it('translates with interpolation and falls back', () => {
    expect(makeT('en')('badge.achieved', { day: 6, days: 7 })).toContain('6 of 7');
    expect(makeT('zh')('tab.explore')).toBe('探索');
    expect(makeT('ar')('tab.explore')).toBe('استكشف');
    expect(makeT('es')('explore.onlyLang', { lang: 'Español' })).toContain('Español');
  });
  it('RTL only for Arabic; device language resolution', () => {
    expect(isRTL('ar')).toBe(true); expect(direction('ar')).toBe('rtl');
    expect(direction('en')).toBe('ltr');
    expect(resolveLang('es-MX')).toBe('es'); expect(resolveLang('zh_Hans')).toBe('zh');
    expect(resolveLang('de-DE')).toBe('en'); expect(resolveLang(null)).toBe('en');
  });
  it('Intl formatting: numbers, money, dates, time labels', () => {
    expect(formatNumber('en', 1204)).toBe('1,204');
    expect(formatMoney('en', 14.99)).toBe('$14.99');
    expect(formatMoney('fr', 14.99)).toContain('14,99');
    expect(formatDate('en', new Date('2026-12-21T12:00:00Z'), 'America/Vancouver')).toContain('21');
    expect(formatTimeLabel('en', '6:00 PM')).toMatch(/6:00\s?PM/);
    expect(formatTimeLabel('fr', '6:00 PM')).toContain('18:00');
    expect(formatTimeLabel('en', 'bogus')).toBe('bogus');
  });
});

describe('deep links', () => {
  it('builds canonical web + scheme links', () => {
    expect(activityWebLink('med')).toBe('https://instepa.app/a/med');
    expect(activityWebLink('med', 6)).toBe('https://instepa.app/a/med?badge=6');
    expect(activityDeepLink('jog')).toBe('instepa://a/jog');
    expect(hostWebLink('maya')).toBe('https://instepa.app/host/maya');
    expect(hostDeepLink('maya')).toBe('instepa://host/maya');
  });
  it('parses scheme, https, badge, host, Expo Go and dev-client wrappers', () => {
    expect(parseDeepLink('instepa://a/med')).toEqual({ kind: 'activity', id: 'med' });
    expect(parseDeepLink('https://instepa.app/a/med?badge=6')).toEqual({ kind: 'activity', id: 'med', badgeDay: 6 });
    expect(parseDeepLink('instepa://host/maya')).toEqual({ kind: 'host', id: 'maya' });
    expect(parseDeepLink('exp://192.168.1.5:8081/--/a/jog')).toEqual({ kind: 'activity', id: 'jog' });
    expect(parseDeepLink('instepa://expo-development-client/?url=' + encodeURIComponent('instepa://a/yoga')))
      .toEqual({ kind: 'activity', id: 'yoga' });
  });
  it('unknown / malformed links are graceful', () => {
    expect(parseDeepLink('https://example.com/a/med').kind).toBe('unknown');
    expect(parseDeepLink('instepa://a/').kind).toBe('unknown');
    expect(parseDeepLink('instepa://a/bad id!').kind).toBe('unknown');
    expect(parseDeepLink(null).kind).toBe('unknown');
    expect(parseDeepLink('not a url').kind).toBe('unknown');
  });
});

describe('share landing pages', () => {
  const med = ACTIVITIES.find(a => a.id === 'med')!;
  it('activity page has OG/Twitter preview, badge image, deep-link CTA', () => {
    const html = activityLandingHtml(med, { origin: 'http://localhost:8787', badgeDay: 6 });
    expect(html).toContain('property="og:title"');
    expect(html).toContain('Wow, I achieved 6 of 15!');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('http://localhost:8787/series/med/badge.png?format=square&amp;day=6');
    expect(html).toContain('href="instepa://a/med?badge=6"');
    expect(html).toContain('rel="canonical" href="https://instepa.app/a/med?badge=6"');
  });
  it('escapes HTML in activity fields', () => {
    const evil = { ...med, title: '<script>alert(1)</script>', description: 'a & b' };
    const html = activityLandingHtml(evil);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
  it('host page lists host activities with CTA', () => {
    const html = hostLandingHtml('maya', 'Maya R.', ACTIVITIES.filter(a => a.hostId === 'maya'));
    expect(html).toContain('Maya R.');
    expect(html).toContain('href="instepa://host/maya"');
  });
  it('backend serves /a/:id and /host/:id, 404s unknown', async () => {
    const server = createApp();
    await new Promise<void>(r => server.listen(0, r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const a = await fetch(`${base}/a/med?badge=6`);
      expect(a.status).toBe(200);
      expect(a.headers.get('content-type')).toContain('text/html');
      expect(await a.text()).toContain('og:image');
      const h = await fetch(`${base}/host/maya`);
      expect(h.status).toBe(200);
      expect((await fetch(`${base}/a/nope`)).status).toBe(404);
      expect((await fetch(`${base}/host/nope`)).status).toBe(404);
    } finally { server.close(); }
  });
});
