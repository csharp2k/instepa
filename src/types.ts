export type TimeMode = 'live' | 'local'; // Live together | In your time
export type Guidance = 'video' | 'audio' | 'steps';
export type Lang = 'en' | 'es' | 'zh' | 'ja' | 'fr' | 'ar';

export interface GuidanceDay {
  day: number; title: string; instructions: string; mediaUrl?: string; // audio/video link for that session
}

export interface Activity {
  id: string;
  title: string;
  host: string;
  hostId: string;
  emoji: string;
  color: string;
  minutes: number;
  days: number;
  timeLabel: string; // e.g. "6:00 PM"
  mode: TimeMode;
  language: Lang;
  price: number; // 0 = free, USD for whole series
  firstFree?: boolean;
  guidance: Guidance;
  attendees: number;
  likes: number;
  description: string;
  instructions: string;
  mine?: boolean;
  doneDays?: number; // appearances so far (sample state)
  currentDay?: number;
  finished?: boolean;
  aiHost?: boolean; // clearly-labelled AI starter host, never a human
  guidancePlan?: GuidanceDay[]; // per-session host guidance, day 1..N
}

export interface Attachment {
  uri?: string; dataUrl?: string; mimeType?: string; fileName?: string; fileSize?: number;
  width?: number; height?: number; durationMs?: number;
}
export interface ChatMsg { id: string; from: string; authorId?: string; text: string; kind: 'text' | 'picture' | 'voice'; removed?: boolean; at?: number; attachment?: Attachment; }
export interface Post { id: string; from: string; authorId?: string; text: string; likes: number; host?: boolean; removed?: boolean; at?: number; }
