import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Activity } from '../src/types';
import { badgeShareUrl, generateBadgePng, generateBadgeSvg, type BadgeFormat } from './badge-image';

/**
 * Badge render cache: keyed by hash of every input that changes the image
 * (activity fields, check-in days, day, format, share URL, date). Memory
 * first, optional disk dir (BADGE_CACHE_DIR) so restarts stay warm.
 * Production swaps disk for object storage; key/headers stay the same.
 */
export interface CachedBadge { body: Buffer; contentType: string; etag: string; hit: boolean }

export function badgeCacheKey(a: Activity, checkinDays: number[], day: number, format: BadgeFormat, kind: 'png' | 'svg', date = new Date()): string {
  const material = JSON.stringify({
    id: a.id, title: a.title, host: a.host, color: a.color, days: a.days,
    attendees: a.attendees, checkinDays: [...checkinDays].sort((x, y) => x - y),
    day, format, kind, url: badgeShareUrl(a), date: date.toISOString().slice(0, 10),
  });
  return createHash('sha256').update(material).digest('hex').slice(0, 32);
}

export class BadgeCache {
  private memory = new Map<string, Buffer>();
  hits = 0; misses = 0;
  constructor(private dir = process.env.BADGE_CACHE_DIR) {
    if (this.dir) { try { mkdirSync(this.dir, { recursive: true }); } catch { this.dir = undefined; } }
  }
  get(a: Activity, checkinDays: number[], day: number, format: BadgeFormat, kind: 'png' | 'svg'): CachedBadge {
    const key = badgeCacheKey(a, checkinDays, day, format, kind);
    const etag = `"badge-${key}"`;
    const contentType = kind === 'png' ? 'image/png' : 'image/svg+xml';
    const mem = this.memory.get(key);
    if (mem) { this.hits++; return { body: mem, contentType, etag, hit: true }; }
    if (this.dir) {
      const file = join(this.dir, `${key}.${kind}`);
      if (existsSync(file)) {
        const body = readFileSync(file);
        this.memory.set(key, body); this.hits++;
        return { body, contentType, etag, hit: true };
      }
    }
    this.misses++;
    const body = kind === 'png'
      ? generateBadgePng(a, checkinDays, day, { format })
      : Buffer.from(generateBadgeSvg(a, checkinDays, day, { format }));
    this.memory.set(key, body);
    if (this.dir) { try { writeFileSync(join(this.dir, `${key}.${kind}`), body); } catch { /* cache is best-effort */ } }
    return { body, contentType, etag, hit: false };
  }
  get size() { return this.memory.size; }
}
export const badgeCache = new BadgeCache();
export const BADGE_CACHE_HEADERS = { 'cache-control': 'public, max-age=86400, immutable' } as const;
