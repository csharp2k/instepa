import { badgeProgress } from '../src/domain/rules';
import type { Activity } from '../src/types';

/**
 * Badge image generation — real SVG renderer (local), PNG export stubbed.
 * Production: render square 1080x1080 + story 1080x1920 (satori/resvg or
 * canvas) to Supabase Storage with a real QR to instepa.app/a/<slug>.
 * Earned badges persist after Exit.
 */
export function generateBadgeSvg(a: Activity, checkinDays: number[], day: number): string {
  const p = badgeProgress(checkinDays, a.days, day);
  const dots = p.statuses.map((st, i) =>
    `<circle cx="${70 + i * 34}" cy="880" r="11" fill="${st === 'earned' ? '#0E7C6B' : '#D8D2C4'}"/>`).join('');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <rect width="1080" height="1080" fill="#FFF8EE"/>
  <rect width="1080" height="460" fill="${a.color}"/>
  <text x="540" y="270" font-size="180" text-anchor="middle">${a.emoji}</text>
  <circle cx="540" cy="460" r="95" fill="#FFD34D" stroke="#E3A008" stroke-width="8"/>
  <text x="540" y="490" font-size="64" font-weight="900" text-anchor="middle" fill="#7A5200">${p.earnedCount}/${a.days}</text>
  <text x="540" y="650" font-size="58" font-weight="900" text-anchor="middle" fill="#173A3A">${esc(p.headline)}</text>
  <text x="540" y="725" font-size="40" text-anchor="middle" fill="#173A3A">${esc(a.title)}</text>
  <text x="540" y="785" font-size="34" text-anchor="middle" fill="#6B7A78">with ${esc(a.host)} and ${a.attendees} others</text>
  ${dots}
  <text x="540" y="985" font-size="34" font-weight="800" text-anchor="middle" fill="#173A3A">Instepa. Get in step with your people</text>
  <text x="540" y="1035" font-size="28" text-anchor="middle" fill="#6B7A78">instepa.app/a/${a.id}</text>
</svg>`;
}

export async function generateBadgeImages(a: Activity, checkinDays: number[], day: number):
  Promise<{ squareSvg: string; story: string }> {
  return {
    squareSvg: generateBadgeSvg(a, checkinDays, day),
    story: 'TODO: 1080x1920 PNG render + storage upload (needs storage bucket)',
  };
}
