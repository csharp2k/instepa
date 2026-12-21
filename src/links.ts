/**
 * Instepa deep links — one canonical shape everywhere (share sheet, badge
 * QR, landing page CTA, app handler):
 *   https://instepa.app/a/<activityId>            activity (rich preview page)
 *   https://instepa.app/a/<activityId>?badge=<n>  badge share for day n
 *   https://instepa.app/host/<hostId>             host share
 *   instepa://a/<activityId>  (+ ?badge=n)        in-app deep link
 *   instepa://host/<hostId>
 * instepa.app is not registered yet; the https form is the shareable
 * placeholder that becomes real when the domain + landing host go live.
 */
export const WEB_BASE = 'https://instepa.app';
export const SCHEME = 'instepa';

export type DeepLink =
  | { kind: 'activity'; id: string; badgeDay?: number }
  | { kind: 'host'; id: string }
  | { kind: 'unknown'; raw: string };

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const activityWebLink = (id: string, badgeDay?: number) =>
  `${WEB_BASE}/a/${encodeURIComponent(id)}${badgeDay ? `?badge=${badgeDay}` : ''}`;
export const hostWebLink = (hostId: string) => `${WEB_BASE}/host/${encodeURIComponent(hostId)}`;
export const activityDeepLink = (id: string, badgeDay?: number) =>
  `${SCHEME}://a/${encodeURIComponent(id)}${badgeDay ? `?badge=${badgeDay}` : ''}`;
export const hostDeepLink = (hostId: string) => `${SCHEME}://host/${encodeURIComponent(hostId)}`;

/** Parse any incoming URL (scheme, https, Expo Go/dev-client wrapped). Never throws. */
export function parseDeepLink(raw: string | null | undefined): DeepLink {
  if (!raw) return { kind: 'unknown', raw: '' };
  let url = raw.trim();
  // Dev-client/Expo Go wrappers carry the real target in ?url= / __expo_url=
  try {
    const u = new URL(url);
    const inner = u.searchParams.get('__expo_url') || u.searchParams.get('url');
    if (inner && /^(instepa|https?):\/\//.test(inner)) url = inner;
  } catch { /* fall through to regex parsing */ }
  // Expo Go path form: exp://host:port/--/a/<id>
  url = url.replace(/^exp:\/\/[^/]+\/--\//, `${SCHEME}://`);
  const m = url.match(/^(?:instepa:\/\/|https?:\/\/(?:www\.)?instepa\.app\/)(a|host)\/([^/?#]+)(?:\?([^#]*))?/i);
  if (!m) return { kind: 'unknown', raw };
  const id = decodeURIComponent(m[2]);
  if (!ID.test(id)) return { kind: 'unknown', raw };
  if (m[1].toLowerCase() === 'host') return { kind: 'host', id };
  const badge = new URLSearchParams(m[3] ?? '').get('badge');
  const badgeDay = badge && /^\d+$/.test(badge) ? Number(badge) : undefined;
  return { kind: 'activity', id, ...(badgeDay ? { badgeDay } : {}) };
}
