export type Membership = 'free' | 'monthly' | 'yearly';
export const MEMBERSHIP_PRICES = { monthly: 14.99, yearly: 119.99 } as const;

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Anyone may host free; charging attendees requires paid membership. */
export function canChargeAttendees(membership: Membership): boolean {
  return membership === 'monthly' || membership === 'yearly';
}
export function validateSeriesPricing(price: number, membership: Membership): { ok: boolean; reason?: string } {
  if (price < 0) return { ok: false, reason: 'Price cannot be negative' };
  if (price > 0 && !canChargeAttendees(membership))
    return { ok: false, reason: 'Paid activities require paid host membership ($14.99/month or $119.99/year)' };
  return { ok: true };
}

export interface Earnings { gross: number; membershipCost: number; take: number; perSession: number }
export function earningsHelper(attendees: number, price: number, days: number, membership: Membership = 'monthly'): Earnings {
  const gross = round2(attendees * price);
  const membershipCost = price > 0 ? MEMBERSHIP_PRICES[membership === 'yearly' ? 'yearly' : 'monthly'] : 0;
  const take = round2(gross - membershipCost);
  return { gross, membershipCost, take, perSession: days > 0 ? round2(take / days) : 0 };
}

/**
 * Exit refund rule: full refund before session 2 starts; after that,
 * pro-rata for sessions not yet started. Earned badges are always retained.
 * `sessionsStarted` = how many sessions have begun (0..days).
 */
export function exitRefund(opts: { price: number; days: number; sessionsStarted: number; paid: boolean }):
  { refund: number; badgeRetained: true; rule: 'free' | 'unpaid' | 'full' | 'pro-rata' | 'none' } {
  const { price, days, sessionsStarted, paid } = opts;
  if (price <= 0) return { refund: 0, badgeRetained: true, rule: 'free' };
  if (!paid) return { refund: 0, badgeRetained: true, rule: 'unpaid' }; // e.g. still in first-class-free
  if (sessionsStarted < 2) return { refund: round2(price), badgeRetained: true, rule: 'full' };
  const remaining = Math.max(0, days - sessionsStarted);
  if (remaining === 0) return { refund: 0, badgeRetained: true, rule: 'none' };
  return { refund: round2((price * remaining) / days), badgeRetained: true, rule: 'pro-rata' };
}

export type DayStatus = 'earned' | 'missed' | 'upcoming' | 'today';
export interface BadgeProgress {
  total: number; earnedCount: number; statuses: DayStatus[];
  headline: string; // "Wow, I achieved 6 of 7!"
}
/** Truthful per-day badge progress from actual check-in days (1-based). */
export function badgeProgress(checkinDays: Iterable<number>, total: number, currentDay: number): BadgeProgress {
  const earned = new Set([...checkinDays].filter(d => d >= 1 && d <= total));
  const statuses: DayStatus[] = Array.from({ length: total }, (_, i) => {
    const day = i + 1;
    if (earned.has(day)) return 'earned';
    if (day < currentDay) return 'missed';
    if (day === currentDay) return 'today';
    return 'upcoming';
  });
  return {
    total, earnedCount: earned.size, statuses,
    headline: `Wow, I achieved ${earned.size} of ${total}!`,
  };
}

/** Check-in is valid in [start-5min, end+5min grace]; server time is truth. */
export function checkinWindow(startsAtUtc: string, endsAtUtc: string, now = new Date()):
  'too-early' | 'open' | 'closed' {
  const start = new Date(startsAtUtc).getTime() - 5 * 60_000;
  const end = new Date(endsAtUtc).getTime() + 5 * 60_000;
  if (now.getTime() < start) return 'too-early';
  if (now.getTime() > end) return 'closed';
  return 'open';
}
