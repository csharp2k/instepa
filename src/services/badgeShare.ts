import { Platform, Share } from 'react-native';
import { badgePngUrl } from './classroom';
import type { Activity, Lang } from '../types';
import { activityWebLink } from '../links';
import { makeT } from '../i18n';

/**
 * Share the generated badge picture (square PNG from the backend) via the
 * native share sheet; falls back to text + link when no backend/image is
 * available (local preview, web). Never throws.
 */
export async function shareBadgeImage(a: Activity, day: number, format: 'square' | 'story' = 'square', lang: Lang = 'en'): Promise<'image' | 'link'> {
  const t = makeT(lang);
  const link = activityWebLink(a.id, a.doneDays ?? day);
  const text = t('badge.shareText', { done: a.doneDays ?? day, days: a.days, title: a.title, link });
  const url = badgePngUrl(a.id, format, day);
  if (url && Platform.OS !== 'web') {
    try {
      const Sharing = await import('expo-sharing');
      const { File, Paths } = await import('expo-file-system');
      if (await Sharing.isAvailableAsync()) {
        const dest = new File(Paths.cache, `instepa-badge-${a.id}-${format}.png`);
        const file = await File.downloadFileAsync(url, dest);
        await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: t('badge.shareTitle') });
        return 'image';
      }
    } catch { /* fall through to link share */ }
  }
  await Share.share({ message: text, url: link, title: t('badge.shareTitle') }).catch(() => {});
  return 'link';
}

export async function shareBadgeLink(a: Activity, lang: Lang = 'en'): Promise<void> {
  const link = activityWebLink(a.id, a.doneDays);
  await Share.share({ message: makeT(lang)('badge.shareText', { done: a.doneDays ?? 0, days: a.days, title: a.title, link }), url: link }).catch(() => {});
}

/** Host/activity invite share (Host tab + activity page). */
export async function shareActivityInvite(a: Activity, lang: Lang = 'en'): Promise<void> {
  const link = activityWebLink(a.id);
  await Share.share({ message: makeT(lang)('activity.shareInvite', { title: a.title, link }), url: link }).catch(() => {});
}
