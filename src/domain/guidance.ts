import type { Activity, GuidanceDay } from '../types';

/** Per-session host guidance plan (day 1..N). Pure local logic. */
export function defaultGuidancePlan(a: Pick<Activity, 'days' | 'instructions' | 'guidance'>): GuidanceDay[] {
  return Array.from({ length: a.days }, (_, i) => ({
    day: i + 1,
    title: i === 0 ? 'Welcome & settle in' : i === a.days - 1 ? 'Final session & celebrate' : `Session ${i + 1}`,
    instructions: a.instructions,
    mediaUrl: undefined,
  }));
}
export function normalizeGuidancePlan(plan: GuidanceDay[] | undefined, days: number, fallbackInstructions = ''): GuidanceDay[] {
  const byDay = new Map((plan ?? []).filter(g => g.day >= 1 && g.day <= days).map(g => [g.day, g]));
  return Array.from({ length: days }, (_, i) => {
    const g = byDay.get(i + 1);
    return {
      day: i + 1,
      title: g?.title?.trim() || `Session ${i + 1}`,
      instructions: g?.instructions?.trim() || fallbackInstructions,
      mediaUrl: g?.mediaUrl?.trim() || undefined,
    };
  });
}
export function guidanceForDay(a: Activity, day = a.currentDay ?? 1): GuidanceDay {
  const plan = normalizeGuidancePlan(a.guidancePlan, a.days, a.instructions);
  return plan[Math.min(Math.max(day, 1), a.days) - 1];
}
/** Duplicate / run-it-again: new series carrying the guidance plan. */
export function duplicateActivity(a: Activity, newId: string): Activity {
  return {
    ...a, id: newId, attendees: 0, likes: 0, doneDays: 0, currentDay: 1, finished: false,
    guidancePlan: normalizeGuidancePlan(a.guidancePlan, a.days, a.instructions).map(g => ({ ...g })),
  };
}
