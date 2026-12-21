import { Platform, Share } from 'react-native';
import { badgePngUrl } from './classroom';
import type { Activity } from '../types';

/**
 * Share the generated badge picture (square PNG from the backend) via the
 * native share sheet; falls back to text + link when no backend/image is
 * available (local preview, web). Never throws.
 */
export async function shareBadgeImage(a: Activity, day: number, format: 'square' | 'story' = 'square'): Promise<'image' | 'link'> {
  const link = `https://instepa.app/a/${a.id}`;
  const text = `Wow, I achieved ${a.doneDays ?? day} of ${a.days}! ${a.title} — get in step with your people: ${link}`;
  const url = badgePngUrl(a.id, format, day);
  if (url && Platform.OS !== 'web') {
    try {
      const Sharing = await import('expo-sharing');
      const { File, Paths } = await import('expo-file-system');
      if (await Sharing.isAvailableAsync()) {
        const dest = new File(Paths.cache, `instepa-badge-${a.id}-${format}.png`);
        const file = await File.downloadFileAsync(url, dest);
        await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: 'Share your badge' });
        return 'image';
      }
    } catch { /* fall through to link share */ }
  }
  await Share.share({ message: text, url: link, title: 'My Instepa badge' }).catch(() => {});
  return 'link';
}

export async function shareBadgeLink(a: Activity): Promise<void> {
  const link = `https://instepa.app/a/${a.id}`;
  await Share.share({ message: `${a.title} — join the next series on Instepa: ${link}`, url: link }).catch(() => {});
}
