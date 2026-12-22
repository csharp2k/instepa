import type { Activity, Lang } from '../types';
import { parseTimeLabel } from './schedule';

export type Category = 'all' | 'meditation' | 'yoga' | 'jogging' | 'reading' | 'noscroll' | 'walking' | 'other';
export type SortMode = 'foryou' | 'soon' | 'likes' | 'attendees' | 'new';
export const CATEGORIES: Category[] = ['all', 'meditation', 'yoga', 'jogging', 'reading', 'noscroll', 'walking'];

const KEYWORDS: Record<Exclude<Category, 'all' | 'other'>, string[]> = {
  meditation: ['meditation', 'meditate', 'mindful', 'calm', 'breath', '冥想', '瞑想', 'meditación', 'méditation', 'تأمل'],
  yoga: ['yoga', 'flow', 'stretch', 'tai chi', '太极', 'ストレッチ', 'estiramiento', 'étirement', 'يوغا'],
  jogging: ['jog', 'run', 'running', 'trot', '跑步', 'ジョギング', 'correr', 'course', 'جري'],
  reading: ['read', 'book', 'pages', 'writing', 'lectura', 'leer', 'lecture', 'livre', '阅读', '読書', 'قراءة'],
  noscroll: ['no-scroll', 'noscroll', 'phone down', 'scroll', 'sin móvil', 'sans écran', '放下手机', 'スマホ', 'بدون هاتف'],
  walking: ['walk', 'sunrise walk', 'caminar', 'marche', '散步', '散歩', 'مشي'],
};

export function activityCategory(a: Activity): Category {
  const hay = `${a.id} ${a.title} ${a.description} ${a.emoji}`.toLowerCase();
  for (const [cat, words] of Object.entries(KEYWORDS) as [Category, string[]][])
    if (words.some(w => hay.includes(w))) return cat;
  if (a.emoji.includes('🧘')) return 'meditation';
  if (a.emoji.includes('🏃')) return 'jogging';
  if (a.emoji.includes('📚') || a.emoji.includes('✍')) return 'reading';
  if (a.emoji.includes('📵')) return 'noscroll';
  if (a.emoji.includes('🌅')) return 'walking';
  if (a.emoji.includes('🌿')) return 'yoga';
  return 'other';
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();

/** Search title/host/description/keywords; query language need not match UI. */
export function searchActivities(list: Activity[], query: string, category: Category = 'all', _lang?: Lang): Activity[] {
  const q = norm(query);
  return list.filter(a => {
    if (category !== 'all' && activityCategory(a) !== category) return false;
    if (!q) return true;
    const cat = activityCategory(a);
    const hay = norm(`${a.title} ${a.host} ${a.hostId} ${a.description} ${a.instructions} ${cat} ${(KEYWORDS[cat as keyof typeof KEYWORDS] ?? []).join(' ')} ${a.language}`);
    return q.split(/\s+/).every(token => hay.includes(token));
  });
}

function minutesUntilToday(a: Activity, now: Date): number {
  try {
    const { hour, minute } = parseTimeLabel(a.timeLabel);
    let diff = hour * 60 + minute - (now.getHours() * 60 + now.getMinutes());
    if (diff < -a.minutes) diff += 24 * 60; // tomorrow's occurrence
    return diff;
  } catch { return 24 * 60; }
}

export function rankActivities(list: Activity[], sort: SortMode, now = new Date()): Activity[] {
  const out = [...list];
  switch (sort) {
    case 'soon': return out.sort((a, b) => minutesUntilToday(a, now) - minutesUntilToday(b, now) || b.attendees - a.attendees);
    case 'likes': return out.sort((a, b) => b.likes - a.likes);
    case 'attendees': return out.sort((a, b) => b.attendees - a.attendees);
    case 'new': return out.sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || a.attendees - b.attendees);
    default: return out.sort((a, b) => (b.likes + b.attendees * 2) - (a.likes + a.attendees * 2));
  }
}
