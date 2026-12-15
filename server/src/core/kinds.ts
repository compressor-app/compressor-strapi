import type { Kind } from '../types';

/** The kind of file the API handles it as, or `null` when the plugin leaves it alone. */
export const kindOf = (mime: string | null | undefined): Kind | null => {
  if (!mime) return null;
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'document';

  return null;
};
