import type { Activity, Lang } from '../types';
import { activityWebLink } from '../links';

/**
 * Local AI starter hosts + host co-pilot. Pure templates/logic — no
 * external AI API, no account. AI series are ALWAYS labelled (aiHost)
 * and never presented as a human host.
 */
export const AI_HOST_NAME = 'Instepa AI Guide';
export const isAiActivity = (a: Activity) => !!a.aiHost || a.hostId.startsWith('ai-');

/** Starter series filling language/time gaps so Explore is never empty. */
export function aiStarterSeries(): Activity[] {
  const base = { host: AI_HOST_NAME, price: 0, attendees: 0, likes: 0, aiHost: true, doneDays: 0, currentDay: 1 };
  return [
    { ...base, id: 'ai-fr-breath', hostId: 'ai-fr', title: 'Respiration calme 10 min × 7 jours', emoji: '🤖', color: '#E3F2D8', minutes: 10, days: 7, timeLabel: '7:00 AM', mode: 'local' as const, language: 'fr' as const, guidance: 'audio' as const, description: 'Série de démarrage guidée par IA, clairement étiquetée. Respirez ensemble, chaque matin.', instructions: 'Guide audio IA : installez-vous, respirez lentement, cochez votre présence.' },
    { ...base, id: 'ai-ar-walk', hostId: 'ai-ar', title: 'مشي صباحي ١٥ دقيقة × ٧ أيام', emoji: '🤖', color: '#FFE9B8', minutes: 15, days: 7, timeLabel: '6:30 AM', mode: 'local' as const, language: 'ar' as const, guidance: 'steps' as const, description: 'سلسلة بداية بإرشاد الذكاء الاصطناعي، موسومة بوضوح. امشوا معًا كل صباح.', instructions: 'إرشاد خطوات من الذكاء الاصطناعي: اخرج، امشِ بهدوء، وسجّل حضورك.' },
    { ...base, id: 'ai-es-stretch', hostId: 'ai-es', title: 'Estiramiento suave 10 min × 7 días', emoji: '🤖', color: '#FFE3EE', minutes: 10, days: 7, timeLabel: '8:00 AM', mode: 'local' as const, language: 'es' as const, guidance: 'steps' as const, description: 'Serie inicial guiada por IA, claramente etiquetada. Estira en compañía.', instructions: 'Guía de pasos de IA: cuello, hombros, espalda, respira.' },
    { ...base, id: 'ai-en-noscroll', hostId: 'ai-en', title: 'AI starter: no-scroll 30 min × 7 days', emoji: '🤖', color: '#E6DEFF', minutes: 30, days: 7, timeLabel: '8:00 PM', mode: 'local' as const, language: 'en' as const, guidance: 'steps' as const, description: 'Clearly-labelled AI starter series. Phone down together, check in, go live it.', instructions: 'AI step guide: check in, phone in another room, return to close.' },
    { ...base, id: 'ai-zh-breath', hostId: 'ai-zh', title: 'AI入门：呼吸放松 10分钟 × 7天', emoji: '🤖', color: '#DFF3F0', minutes: 10, days: 7, timeLabel: '9:00 PM', mode: 'local' as const, language: 'zh' as const, guidance: 'audio' as const, description: '明确标注的AI入门系列。一起呼吸，放松身心。', instructions: 'AI音频引导：坐好，缓慢呼吸，打卡。' },
    { ...base, id: 'ai-ja-walk', hostId: 'ai-ja', title: 'AI入門：朝の散歩 15分 × 7日', emoji: '🤖', color: '#FDE2E4', minutes: 15, days: 7, timeLabel: '6:30 AM', mode: 'local' as const, language: 'ja' as const, guidance: 'steps' as const, description: '明確に表示されたAI入門シリーズ。一緒に朝の散歩をしましょう。', instructions: 'AIステップガイド：外に出て、ゆっくり歩いて、チェックイン。' },
  ];
}

/** Which preferred languages have no human series yet (gap AI fills). */
export function languageGaps(activities: Activity[], langs: Lang[]): Lang[] {
  return langs.filter(l => !activities.some(a => a.language === l && !isAiActivity(a)));
}

const COVER_COLORS: Record<string, string> = {
  meditation: '#D8EFE3', yoga: '#E3F2D8', jogging: '#FFD9C7', walking: '#FFE9B8',
  reading: '#FDE2E4', noscroll: '#E6DEFF', breathing: '#DFF3F0', cooking: '#FFE0CC',
};
export interface CopilotSuggestion { title: string; description: string; color: string; emoji: string }
const KEYWORDS: [RegExp, string, string][] = [
  [/meditat|mindful|calm/i, 'meditation', '🧘'], [/yoga|stretch/i, 'yoga', '🌿'],
  [/jog|run/i, 'jogging', '🏃'], [/walk/i, 'walking', '🌅'],
  [/read|book/i, 'reading', '📚'], [/scroll|phone/i, 'noscroll', '📵'],
  [/breath/i, 'breathing', '🌬️'], [/cook|meal/i, 'cooking', '🍳'],
];
/** Co-pilot: title/description/cover suggestions from template + keywords. */
export function copilotSuggest(templateTitle: string, minutes: number, days: number, keywords = ''): CopilotSuggestion {
  const hit = KEYWORDS.find(([re]) => re.test(`${templateTitle} ${keywords}`));
  const kind = hit?.[1] ?? 'meditation';
  const kw = keywords.trim();
  return {
    title: kw ? `${kw} — ${minutes} min × ${days} days, together` : templateTitle,
    description: `A gentle ${days}-day routine, ${minutes} minutes at a time. Show up together, check in, earn your badge — routine beats scrolling.`,
    color: COVER_COLORS[kind], emoji: hit?.[2] ?? '🌿',
  };
}

const SHARE_COPY: Record<Lang, (a: Activity, link: string) => string> = {
  en: (a, link) => `Join me: ${a.title} — ${a.minutes} min × ${a.days} days on Instepa. Get in step with your people: ${link}`,
  es: (a, link) => `Únete: ${a.title} — ${a.minutes} min × ${a.days} días en Instepa. ${link}`,
  zh: (a, link) => `一起来：${a.title} — ${a.minutes}分钟 × ${a.days}天，在 Instepa。${link}`,
  ja: (a, link) => `一緒にどうぞ：${a.title} — ${a.minutes}分 × ${a.days}日、Instepaで。${link}`,
  fr: (a, link) => `Rejoignez-moi : ${a.title} — ${a.minutes} min × ${a.days} jours sur Instepa. ${link}`,
  ar: (a, link) => `انضم إليّ: ${a.title} — ${a.minutes} دقيقة × ${a.days} أيام على Instepa. ${link}`,
};
/** Share-post copy in the activity's own language. */
export function sharePostCopy(a: Activity): string {
  return (SHARE_COPY[a.language] ?? SHARE_COPY.en)(a, activityWebLink(a.id));
}

/** Next-series suggestion after completion (run again, slightly deeper). */
export function nextSeriesSuggestion(a: Activity): { title: string; days: number; minutes: number; reason: string } {
  const days = a.days >= 30 ? a.days : a.days >= 15 ? 30 : a.days >= 7 ? 15 : 7;
  return {
    title: a.title.replace(/\d+\s*(days|天|日|jours|días|أيام)/i, `${days} days`),
    days, minutes: a.minutes,
    reason: days === a.days ? 'Run it again with your crew' : `You finished ${a.days} days — go deeper with ${days}`,
  };
}
