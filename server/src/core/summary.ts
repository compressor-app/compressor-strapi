import type { Outcome, RecordData } from '../types';

/** Combines the outcome of a file and of its formats into what is recorded. */
export const summarize = (main: Outcome, formats: Outcome[]): RecordData => {
  const all = [main, ...formats];
  const files = all.filter((item) => item.changed).length;
  const failed = all.find((item) => item.error);
  const sum = (key: 'originalSize' | 'size') => all.reduce((total, item) => total + item[key], 0);

  return {
    compressedSize: main.size,
    error: failed?.error ?? null,
    files,
    originalSize: main.originalSize,
    savedBytes: sum('originalSize') - sum('size'),
    status: files > 0 ? 'compressed' : failed ? 'failed' : main.skipped ? 'skipped' : 'unchanged',
    totalBytes: sum('originalSize'),
  };
};
