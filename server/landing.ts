import { activityDeepLink, activityWebLink, hostDeepLink, hostWebLink, WEB_BASE } from '../src/links';
import type { Activity } from '../src/types';

const esc = (s: string) => s.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * Share landing page for GET /a/:id — what social/email crawlers preview
 * (Open Graph + Twitter card) and humans land on: activity, host, schedule,
 * badge/cover image, and a Join CTA that deep-links into the app
 * (instepa://a/<id>), falling back to staying on the page.
 * `origin` is the public base serving this backend (badge image URL).
 */
export function activityLandingHtml(a: Activity, opts: { origin?: string; badgeDay?: number } = {}): string {
  const origin = (opts.origin ?? WEB_BASE).replace(/\/$/, '');
  const badgeDay = opts.badgeDay && opts.badgeDay > 0 ? opts.badgeDay : undefined;
  const title = badgeDay
    ? `Wow, I achieved ${badgeDay} of ${a.days}! — ${a.title}`
    : `${a.title} · Instepa`;
  const desc = `${a.minutes} min × ${a.days} days with ${a.host} · ${a.mode === 'live' ? 'Live together' : 'In your time'} · ${a.price === 0 ? 'Free' : `$${a.price.toFixed(2)}${a.firstFree ? ', first class free' : ''}`}. ${a.description}`;
  const image = `${origin}/series/${encodeURIComponent(a.id)}/badge.png?format=square${badgeDay ? `&day=${badgeDay}` : ''}`;
  const canonical = activityWebLink(a.id, badgeDay);
  const deep = activityDeepLink(a.id, badgeDay);
  return page({ title, desc, image, canonical, deep, a, badgeDay });
}

export function hostLandingHtml(hostId: string, hostName: string, acts: Activity[], opts: { origin?: string } = {}): string {
  const origin = (opts.origin ?? WEB_BASE).replace(/\/$/, '');
  const first = acts[0];
  const title = `${hostName} on Instepa — get in step with your people`;
  const desc = acts.length
    ? `${hostName} hosts: ${acts.map(x => x.title).join(' · ')}`
    : `${hostName} hosts routines on Instepa.`;
  const image = first ? `${origin}/series/${encodeURIComponent(first.id)}/badge.png?format=square` : `${origin}/badge.png?activityId=med`;
  return page({ title, desc, image, canonical: hostWebLink(hostId), deep: hostDeepLink(hostId), a: first, hostName });
}

function page(p: { title: string; desc: string; image: string; canonical: string; deep: string; a?: Activity; badgeDay?: number; hostName?: string }): string {
  const a = p.a;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${esc(p.canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Instepa">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${esc(p.canonical)}">
<meta property="og:image" content="${esc(p.image)}">
<meta property="og:image:width" content="1080"><meta property="og:image:height" content="1080">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.desc)}">
<meta name="twitter:image" content="${esc(p.image)}">
<style>body{font-family:system-ui,sans-serif;background:#FFF8EE;color:#0B3B3B;margin:0;padding:24px}
.card{max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:24px}
.cover{height:180px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:80px}
.cta{display:block;text-align:center;background:#E6392B;color:#fff;font-weight:800;
padding:16px;border-radius:999px;text-decoration:none;font-size:18px;margin-top:18px}
.muted{color:#6B7B7B}</style></head>
<body><div class="card">
${a ? `<div class="cover" style="background:${esc(a.color)}">${esc(a.emoji)}</div>` : ''}
<h1>${esc(p.badgeDay && a ? `Wow, I achieved ${p.badgeDay} of ${a.days}!` : (a?.title ?? p.title))}</h1>
${a ? `<p>${esc(a.description)}</p>
<p class="muted">${a.minutes} min × ${a.days} days · ${esc(a.timeLabel)} · ${a.mode === 'live' ? '● Live together' : '◐ In your time'} · with ${esc(a.host)} · ${a.price === 0 ? 'Free' : `$${a.price.toFixed(2)}${a.firstFree ? ' · first class free' : ''}`}</p>` : `<p>${esc(p.desc)}</p>`}
<a class="cta" href="${esc(p.deep)}">Join on Instepa</a>
<p class="muted">Instepa. Get in step with your people · ${esc(p.canonical)}</p>
</div>
<script>
// On a phone with the app installed, try the deep link once; the page
// (and its Join button) stays as the fallback for everyone else.
if (/iPhone|Android/i.test(navigator.userAgent) && !sessionStorage.getItem('instepa-tried')) {
  sessionStorage.setItem('instepa-tried', '1');
  setTimeout(function () { location.href = ${JSON.stringify(p.deep)}; }, 400);
}
</script>
</body></html>`;
}
