import type { Attachment } from '../types';

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const MAX_ATTACHMENT_DATA_CHARS = 2_500_000; // local backend data-URL guard

export function formatDuration(ms?: number): string {
  const sec = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function validateAttachment(kind: 'picture' | 'voice', a?: Attachment): { ok: boolean; reason?: string } {
  if (!a?.uri && !a?.dataUrl) return { ok: false, reason: 'missing' };
  if (a.fileSize && a.fileSize > MAX_ATTACHMENT_BYTES) return { ok: false, reason: 'too-large' };
  if (a.dataUrl && a.dataUrl.length > MAX_ATTACHMENT_DATA_CHARS) return { ok: false, reason: 'too-large' };
  if (kind === 'voice' && a.durationMs != null && (a.durationMs < 300 || a.durationMs > 5 * 60_000)) return { ok: false, reason: 'duration' };
  return { ok: true };
}

/** Strip huge inline data before local persistence; keep uri + metadata. */
export function attachmentForStorage(a?: Attachment): Attachment | undefined {
  if (!a) return undefined;
  const { dataUrl, ...rest } = a;
  return dataUrl && dataUrl.length <= 400_000 ? a : rest;
}
