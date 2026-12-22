/** Moderation & safety — pure local logic shared by app + server. */
export type ReportTargetKind = 'activity' | 'host' | 'discussion_post' | 'room_message';
export type ReportReason = 'spam' | 'harassment' | 'unsafe' | 'other';
export interface Report {
  id: string; reporterId: string; targetKind: ReportTargetKind; targetId: string;
  activityId?: string; reason: ReportReason; note?: string; at: string;
  status: 'open' | 'actioned' | 'dismissed';
}
export type SpamReason = 'empty' | 'links' | 'repetition' | 'rate' | 'shouting';
export interface SpamVerdict { ok: boolean; reason?: SpamReason; score: number }

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|app|xyz|top|click|link)\b)/gi;

/**
 * Heuristic spam screening for discussion/room posting. No external service.
 * Blocks: >2 links, repeated identical text, >5 posts/minute, long
 * all-caps shouting. Score is for queue ordering / future tuning.
 */
export function spamCheck(text: string, recent: { text: string; at: number }[] = [], now = Date.now()): SpamVerdict {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, reason: 'empty', score: 1 };
  const links = trimmed.match(URL_RE)?.length ?? 0;
  if (links > 2) return { ok: false, reason: 'links', score: 0.9 };
  const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (recent.some(r => r.text.trim().toLowerCase().replace(/\s+/g, ' ') === normalized))
    return { ok: false, reason: 'repetition', score: 0.85 };
  const lastMinute = recent.filter(r => now - r.at < 60_000).length;
  if (lastMinute >= 5) return { ok: false, reason: 'rate', score: 0.8 };
  const letters = trimmed.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length >= 30 && letters === letters.toUpperCase())
    return { ok: false, reason: 'shouting', score: 0.6 };
  const score = Math.min(0.5, links * 0.15 + lastMinute * 0.05);
  return { ok: true, score };
}

/** Hide content from blocked authors (by authorId, falling back to display name). */
export function visibleAfterBlocks<T extends { authorId?: string; from: string }>(
  items: T[], blocked: Iterable<string>,
): T[] {
  const set = new Set(blocked);
  return items.filter(i => !set.has(i.authorId ?? i.from) && !set.has(i.from));
}

export function makeReport(input: Omit<Report, 'id' | 'at' | 'status'>, now = new Date()): Report {
  return { ...input, id: `r${now.getTime()}${Math.floor(Math.random() * 1e4)}`, at: now.toISOString(), status: 'open' };
}

/** Host queue: open reports about own activities, oldest first. */
export function hostQueue(reports: Report[], ownActivityIds: Iterable<string>): Report[] {
  const own = new Set(ownActivityIds);
  return reports.filter(r => r.status === 'open' && r.activityId && own.has(r.activityId))
    .sort((a, b) => a.at.localeCompare(b.at));
}
