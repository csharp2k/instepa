import QRCode from 'qrcode';
import { Resvg } from '@resvg/resvg-js';
import { badgeProgress } from '../src/domain/rules';
import type { Activity } from '../src/types';

/**
 * Badge image generation — real SVG + PNG renderer, fully local.
 * Square 1080x1080 (feeds) and story 1080x1920, with a real QR code
 * encoding the share link. Earned badges persist after Exit.
 * Production may cache renders in object storage; rendering itself needs
 * no external service or account.
 */
export type BadgeFormat = 'square' | 'story';
export const BADGE_SIZES: Record<BadgeFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
};

export function badgeShareUrl(a: Activity, base = process.env.INSTEPA_WEB_URL || 'https://instepa.app'): string {
  return `${base.replace(/\/$/, '')}/a/${a.id}`;
}

/** QR as SVG rects (real QR matrix from the `qrcode` package). */
export function qrSvg(url: string, x: number, y: number, size: number): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const cell = size / n;
  let rects = '';
  for (let row = 0; row < n; row++)
    for (let col = 0; col < n; col++)
      if (qr.modules.get(row, col))
        rects += `<rect x="${(x + col * cell).toFixed(2)}" y="${(y + row * cell).toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}"/>`;
  return `<g fill="#173A3A"><rect x="${x - 14}" y="${y - 14}" width="${size + 28}" height="${size + 28}" rx="18" fill="#FFFFFF"/>${rects}</g>`;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Wrap a title to at most 2 lines for the badge card. */
export function wrapTitle(title: string, maxChars = 34): string[] {
  const words = title.split(/\s+/);
  const lines: string[] = [''];
  for (const w of words) {
    if ((lines[lines.length - 1] + ' ' + w).trim().length > maxChars && lines.length < 2) lines.push(w);
    else lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + w).trim();
  }
  return lines.filter(Boolean);
}

export interface BadgeOptions { format?: BadgeFormat; date?: Date; shareUrl?: string }

export function generateBadgeSvg(a: Activity, checkinDays: number[], day: number, opts: BadgeOptions = {}): string {
  const format = opts.format ?? 'square';
  const { width: W, height: H } = BADGE_SIZES[format];
  const p = badgeProgress(checkinDays, a.days, day);
  const url = opts.shareUrl ?? badgeShareUrl(a);
  const date = (opts.date ?? new Date()).toISOString().slice(0, 10);
  const story = format === 'story';
  const coverH = story ? 720 : 380;
  const cy = coverH; // medallion centre sits on cover edge
  const titleLines = wrapTitle(a.title);
  const textY = cy + (story ? 210 : 175);
  // Progress dots, centred, wrapping rows of at most 15.
  const perRow = Math.min(a.days, 15);
  const rows = Math.ceil(a.days / perRow);
  const dotGap = 34;
  let dots = '';
  p.statuses.forEach((st, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, a.days - row * perRow);
    const x = W / 2 - ((inRow - 1) * dotGap) / 2 + (i % perRow) * dotGap;
    const y = textY + (story ? 190 : 150) + titleLines.length * 48 + row * 40;
    dots += `<circle cx="${x}" cy="${y}" r="11" fill="${st === 'earned' ? '#0E7C6B' : st === 'today' ? '#FFD34D' : '#D8D2C4'}"/>`;
  });
  const dotsBottom = textY + (story ? 190 : 150) + titleLines.length * 48 + rows * 40;
  const qrSize = story ? 240 : 105;
  const qrY = story ? H - 470 : dotsBottom + 18;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#FFF8EE"/>
  <rect width="${W}" height="${coverH}" fill="${esc(a.color)}"/>
  <circle cx="${W / 2}" cy="${coverH / 2 - 30}" r="${story ? 190 : 130}" fill="#FFFFFF" opacity="0.55"/>
  <g stroke="#0E7C6B" stroke-width="${story ? 26 : 20}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M ${W / 2 - (story ? 95 : 70)} ${coverH / 2 - 10} L ${W / 2 - (story ? 30 : 22)} ${coverH / 2 + (story ? 58 : 44)} L ${W / 2 + (story ? 105 : 78)} ${coverH / 2 - (story ? 88 : 66)}"/>
  </g>
  <g fill="#E4572E"><circle cx="${W / 2 - (story ? 120 : 90)}" cy="${coverH / 2 + (story ? 105 : 78)}" r="${story ? 17 : 13}"/><circle cx="${W / 2}" cy="${coverH / 2 + (story ? 105 : 78)}" r="${story ? 17 : 13}"/><circle cx="${W / 2 + (story ? 120 : 90)}" cy="${coverH / 2 + (story ? 105 : 78)}" r="${story ? 17 : 13}"/></g>
  <circle cx="${W / 2}" cy="${cy}" r="98" fill="#FFD34D" stroke="#E3A008" stroke-width="9"/>
  <text x="${W / 2}" y="${cy + 26}" font-family="sans-serif" font-size="66" font-weight="900" text-anchor="middle" fill="#7A5200">${p.earnedCount}/${a.days}</text>
  <text x="${W / 2}" y="${textY}" font-family="sans-serif" font-size="60" font-weight="900" text-anchor="middle" fill="#173A3A">${esc(p.headline)}</text>
  ${titleLines.map((l, i) => `<text x="${W / 2}" y="${textY + 66 + i * 50}" font-family="sans-serif" font-size="42" text-anchor="middle" fill="#173A3A">${esc(l)}</text>`).join('\n  ')}
  <text x="${W / 2}" y="${textY + 66 + titleLines.length * 50 + 4}" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#6B7A78">with ${esc(a.host)} and ${a.attendees} others</text>
  ${dots}
  ${qrSvg(url, W / 2 - qrSize / 2, qrY, qrSize)}
  <text x="${W / 2}" y="${qrY + qrSize + 52}" font-family="sans-serif" font-size="32" font-weight="800" text-anchor="middle" fill="#173A3A">Instepa. Get in step with your people</text>
  <text x="${W / 2}" y="${qrY + qrSize + 96}" font-family="sans-serif" font-size="27" text-anchor="middle" fill="#6B7A78">${esc(url.replace(/^https?:\/\//, ''))} · ${date} · join the next series</text>
  ${story ? `<text x="${W / 2}" y="${dotsBottom + 90}" font-family="sans-serif" font-size="36" text-anchor="middle" fill="#6B7A78">Routine beats scrolling.</text>` : ''}
</svg>`;
}

export function generateBadgePng(a: Activity, checkinDays: number[], day: number, opts: BadgeOptions = {}): Buffer {
  const svg = generateBadgeSvg(a, checkinDays, day, opts);
  const { width } = BADGE_SIZES[opts.format ?? 'square'];
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng());
}

export async function generateBadgeImages(a: Activity, checkinDays: number[], day: number):
  Promise<{ squareSvg: string; storySvg: string; squarePng: Buffer; storyPng: Buffer }> {
  return {
    squareSvg: generateBadgeSvg(a, checkinDays, day, { format: 'square' }),
    storySvg: generateBadgeSvg(a, checkinDays, day, { format: 'story' }),
    squarePng: generateBadgePng(a, checkinDays, day, { format: 'square' }),
    storyPng: generateBadgePng(a, checkinDays, day, { format: 'story' }),
  };
}
