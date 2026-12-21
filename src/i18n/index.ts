import type { Lang } from '../types';
import { en, type MessageKey } from './en';
import { es } from './es';
import { zh } from './zh';
import { ja } from './ja';
import { fr } from './fr';
import { ar } from './ar';

export type { MessageKey };
export const LOCALES: Record<Lang, Record<MessageKey, string>> = { en, es, zh, ja, fr, ar };
export const SUPPORTED_LANGS = Object.keys(LOCALES) as Lang[];

/** BCP-47 tag used for Intl formatting per UI language. */
export const LOCALE_TAG: Record<Lang, string> = {
  en: 'en-US', es: 'es-ES', zh: 'zh-CN', ja: 'ja-JP', fr: 'fr-FR', ar: 'ar-EG',
};

export const isRTL = (lang: Lang) => lang === 'ar';
export const direction = (lang: Lang): 'rtl' | 'ltr' => (isRTL(lang) ? 'rtl' : 'ltr');

/** Map a device language code/tag to a supported UI language (fallback en). */
export function resolveLang(code: string | null | undefined): Lang {
  const base = (code ?? '').toLowerCase().split(/[-_]/)[0];
  return (SUPPORTED_LANGS as string[]).includes(base) ? (base as Lang) : 'en';
}

export type TFunction = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** Typed translator: {name} placeholders filled from vars (numbers pre-formatted by caller or raw). */
export function makeT(lang: Lang): TFunction {
  const dict = LOCALES[lang] ?? en;
  return (key, vars) => {
    let s = dict[key] ?? en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

export const formatNumber = (lang: Lang, n: number) =>
  new Intl.NumberFormat(LOCALE_TAG[lang]).format(n);

/** Prices are USD for the whole series; formatted per locale (no FX conversion yet). */
export const formatMoney = (lang: Lang, usd: number) =>
  new Intl.NumberFormat(LOCALE_TAG[lang], { style: 'currency', currency: 'USD' }).format(usd);

export const formatDate = (lang: Lang, date: Date, timeZone: string) =>
  new Intl.DateTimeFormat(LOCALE_TAG[lang], { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(date);

export const formatTime = (lang: Lang, date: Date, timeZone: string) =>
  new Intl.DateTimeFormat(LOCALE_TAG[lang], { hour: 'numeric', minute: '2-digit', timeZone }).format(date);

/**
 * Activity timeLabels are stored as "6:00 PM" (host wall clock). Localize the
 * display: parse to a time-of-day, render in the UI locale. For 'live' mode
 * the label is already the viewer's converted time in sample data; real
 * session instants come from domain/schedule materialization.
 */
export function formatTimeLabel(lang: Lang, label: string, _timeZone = 'America/Vancouver'): string {
  const m = label.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) return label;
  let h = Number(m[1]) % 12;
  if (m[3] && /pm/i.test(m[3])) h += 12;
  if (!m[3]) h = Number(m[1]);
  const d = new Date(Date.UTC(2026, 0, 1, h, Number(m[2])));
  try {
    return new Intl.DateTimeFormat(LOCALE_TAG[lang], { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(d);
  } catch { return label; }
}
