import type { Activity } from '../types';
import { isAiActivity } from './ai';
import type { AnalyticsEvent } from './analytics';
import { seriesFunnel } from './analytics';

export interface HostProfile {
  hostId: string; name: string; isAi: boolean; paidMember: boolean; mine: boolean;
  series: Activity[]; totalAttendees: number; totalLikes: number;
  joins: number; completions: number; badgeShares: number;
}

export function hostProfile(acts: Activity[], hostId: string, analytics: AnalyticsEvent[] = []): HostProfile | undefined {
  const series = acts.filter(a => a.hostId === hostId);
  if (!series.length) return undefined;
  const funnels = series.map(a => seriesFunnel(analytics, a.id));
  return {
    hostId, name: series[0].host, isAi: series.some(isAiActivity),
    paidMember: series.some(a => a.price > 0), mine: series.some(a => a.mine),
    series,
    totalAttendees: series.reduce((n, a) => n + a.attendees, 0),
    totalLikes: series.reduce((n, a) => n + a.likes, 0),
    joins: funnels.reduce((n, f) => n + f.joins, 0),
    completions: funnels.reduce((n, f) => n + f.completions, 0),
    badgeShares: funnels.reduce((n, f) => n + f.badgeShares, 0),
  };
}
