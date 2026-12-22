import { Activity, ChatMsg, Post } from './types';
import { aiStarterSeries } from './domain/ai';

// Sample data for the local MVP. Replaced by Supabase queries in production
// (see supabase/migrations and README "What's stubbed").
export const ACTIVITIES: Activity[] = [
  { id:'jog', title:'15 min @ 6 PM jogging for 7 days', host:'Maya R.', hostId:'maya', emoji:'🏃‍♀️', color:'#FFD9C7', minutes:15, days:7, timeLabel:'6:00 PM', mode:'local', language:'en', price:0, guidance:'audio', attendees:128, likes:342, description:'Easy evening jog, together. Phone in pocket, people in your ears.', instructions:'Warm up 2 min, jog easy, cool down. Audio guide leads.', doneDays:6, currentDay:7 },
  { id:'med', title:'15 min Meditation for 15 days with me', host:'June K.', hostId:'june', emoji:'🧘', color:'#D8EFE3', minutes:15, days:15, timeLabel:'7:00 AM', mode:'live', language:'en', price:14.99, firstFree:true, guidance:'audio', attendees:974, likes:1204, description:'Start the day calm, live together. First class free.', instructions:'Sit comfortably. Live audio guidance, camera optional.', doneDays:11, currentDay:12 },
  { id:'walk', title:'Sunrise walk club, 20 min × 21 days', host:'Tom H.', hostId:'tom', emoji:'🌅', color:'#FFE9B8', minutes:20, days:21, timeLabel:'6:30 AM', mode:'local', language:'en', price:0, guidance:'steps', attendees:456, likes:689, description:'Walk as the sun comes up, wherever you are.', instructions:'Step out, walk briskly, check in with a photo.', doneDays:11, currentDay:12 },
  { id:'yoga', title:'Morning yoga flow, 20 min × 14 days', host:'Priya S.', hostId:'priya', emoji:'🌿', color:'#E3F2D8', minutes:20, days:14, timeLabel:'7:30 AM', mode:'live', language:'en', price:9.99, firstFree:true, guidance:'video', attendees:231, likes:410, description:'Gentle live flow for all levels.', instructions:'Mat ready. Host on video, follow along.' },
  { id:'noscroll', title:'No-scroll hour: phone down at 8 PM', host:'Alex M.', hostId:'alex', emoji:'📵', color:'#E6DEFF', minutes:60, days:7, timeLabel:'8:00 PM', mode:'local', language:'en', price:0, guidance:'steps', attendees:892, likes:1500, description:'One hour, phone down, life up. Check in, then go live it.', instructions:'Check in, put phone in another room, return to close.' },
  { id:'read', title:'Read together 25 min × 10 days', host:'Sofia L.', hostId:'sofia', emoji:'📚', color:'#FDE2E4', minutes:25, days:10, timeLabel:'9:00 PM', mode:'local', language:'es', price:0, guidance:'steps', attendees:340, likes:520, description:'Lectura tranquila en compañía.', instructions:'Bring any book. Silent reading, chat after.' },
  { id:'zh', title:'晨间太极 15 分钟 × 15 天', host:'李老师', hostId:'li', emoji:'☯️', color:'#DFF3F0', minutes:15, days:15, timeLabel:'6:00 AM', mode:'live', language:'zh', price:0, guidance:'video', attendees:618, likes:940, description:'一起晨练，开启一天。', instructions:'跟随老师视频练习。' },
  { id:'ja', title:'朝のストレッチ 10分 × 7日', host:'Yuki', hostId:'yuki', emoji:'🌸', color:'#FFE3EE', minutes:10, days:7, timeLabel:'7:00 AM', mode:'local', language:'ja', price:0, guidance:'video', attendees:204, likes:318, description:'朝の体をほぐしましょう。', instructions:'動画に合わせてストレッチ。' },
  { id:'pages', title:'My morning pages, 10 min × 30 days', host:'You', hostId:'me', emoji:'✍️', color:'#FFF1C9', minutes:10, days:30, timeLabel:'6:45 AM', mode:'local', language:'en', price:0, guidance:'steps', attendees:37, likes:58, description:'Write three pages before the world wakes.', instructions:'Write by hand, no editing.', mine:true, doneDays:9, currentDay:10 },
  { id:'cook', title:'Cook one simple meal, 30 min × 5 days', host:'Marco D.', hostId:'marco', emoji:'🍳', color:'#FFE0CC', minutes:30, days:5, timeLabel:'5:30 PM', mode:'live', language:'en', price:19.99, firstFree:true, guidance:'video', attendees:96, likes:210, description:'Five dinners, zero stress, live together.', instructions:'Ingredients list posted the day before.' },
  ...aiStarterSeries(),
];

export const TEMPLATES = [
  { id:'t-med', name:'🧘 Meditation', title:'15 min Meditation for 15 days with me', minutes:15, days:15, price:14.99, guidance:'audio' as const },
  { id:'t-jog', name:'🏃 Jogging', title:'15 min @ 6 PM jogging for 7 days', minutes:15, days:7, price:0, guidance:'audio' as const },
  { id:'t-noscroll', name:'📵 No-scroll', title:'No-scroll hour: phone down at 8 PM', minutes:60, days:7, price:0, guidance:'steps' as const },
  { id:'t-read', name:'📚 Reading', title:'Read together 25 min × 10 days', minutes:25, days:10, price:0, guidance:'steps' as const },
  { id:'t-yoga', name:'🌿 Yoga', title:'Morning yoga flow, 20 min × 14 days', minutes:20, days:14, price:9.99, guidance:'video' as const },
];

export const SEED_CHAT: ChatMsg[] = [
  { id:'c1', from:'June K. (Host)', authorId:'june', text:'Welcome! Lobby is open — say hi before we start 🧘', kind:'text' },
  { id:'c2', from:'Ana', authorId:'ana', text:'Day 12, feeling calmer already', kind:'text' },
  { id:'c3', from:'Ben', authorId:'ben', text:'[picture: sunrise window]', kind:'picture' },
  { id:'c4', from:'Ana', authorId:'ana', text:'[voice note 0:12]', kind:'voice' },
];

export const SEED_POSTS: Post[] = [
  { id:'p1', from:'June K.', authorId:'june', text:'First session is free to try — come sit with us.', likes:24, host:true },
  { id:'p2', from:'Ana', authorId:'ana', text:'Is camera required? Asking for shy people 🙂', likes:9 },
  { id:'p3', from:'June K.', authorId:'june', text:'Never required. Audio only is perfect.', likes:15, host:true },
];

export const LANGS = [
  { code:'en', label:'English' }, { code:'es', label:'Español' }, { code:'zh', label:'中文' },
  { code:'ja', label:'日本語' }, { code:'fr', label:'Français' }, { code:'ar', label:'العربية' },
] as const;
