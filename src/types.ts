export type TimeMode = 'live' | 'local'; // Live together | In your time
export type Guidance = 'video' | 'audio' | 'steps';
export type Lang = 'en' | 'es' | 'zh' | 'ja' | 'fr' | 'ar';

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
}

export interface ChatMsg { id: string; from: string; text: string; kind: 'text' | 'picture' | 'voice'; }
export interface Post { id: string; from: string; text: string; likes: number; host?: boolean; }
