import type { Compressor } from '@compressor-app/sdk';

import { stat } from 'node:fs/promises';

import type { Kind, Level, Outcome } from '../types';

/**
 * Runs `task` and fails when it is not done in `ms`. The SDK applies its own
 * timeout to every attempt, so with retries a call could take several times as long.
 */
const withDeadline = async <T>(
  ms: number,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;

  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`The compression took longer than ${ms / 1000} seconds.`);

      reject(error);
      controller.abort(error);
    }, ms);
  });

  try {
    return await Promise.race([task(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Compresses the file at `source` and writes the result to `target`, but only
 * when it is smaller. The format is never changed.
 */
export const compressFile = async ({
  client,
  filename,
  kind,
  level,
  source,
  target,
  timeout,
}: {
  client: Compressor;
  filename: string;
  kind: Kind;
  level: Level;
  source: string;
  target: string;
  timeout: number;
}): Promise<Outcome> => {
  const { size: originalSize } = await stat(source);
  const unchanged: Outcome = { changed: false, originalSize, size: originalSize };

  return withDeadline(timeout, async (signal) => {
    const job = await client.upload(
      source,
      { [kind]: { compression: level } },
      { filename, signal, timeout },
    );

    if (!job.output || job.output.size >= originalSize) {
      return unchanged;
    }

    await job.download(target);

    const { size } = await stat(target);

    return size > 0 && size < originalSize ? { changed: true, originalSize, size } : unchanged;
  });
};

/** A short message for the admin panel from whatever was thrown. */
export const messageOf = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);

  return message.length > 300 ? `${message.slice(0, 297)}...` : message;
};

/**
 * Whether the API refused because of the account (the key, the quota, the rate
 * limit) or is unavailable: the next file would fail for the same reason.
 */
export const isAccountError = (error: unknown): boolean =>
  [401, 402, 403, 429, 503].includes((error as { status?: number } | null)?.status ?? 0);
