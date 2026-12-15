export type Status = 'compressed' | 'failed' | 'skipped' | 'unchanged';

export type FileRecord = {
  compressedSize: number | null;
  error: string | null;
  files: number | null;
  originalSize: number | null;
  savedBytes: number | null;
  status: Status;
  totalBytes: number | null;
};

export type FileRow = {
  id: number;
  kind: string | null;
  mime: string;
  name: string;
  record: FileRecord | null;
  size: number;
  thumbnail: string | null;
};

export type FilePage = {
  pagination: { page: number; pageCount: number; pageSize: number; total: number };
  results: FileRow[];
};

export type Overview = {
  account: {
    key: { name: string; prefix: string };
    quota: { limit: number; remaining: number; resets_at: number | null } | null;
  } | null;
  accountError: string | null;
  hasKey: boolean;
  settings: {
    audio: string | false;
    document: string | false;
    image: string | false;
    onUpload: boolean;
    responsiveFormats: boolean;
    video: string | false;
  };
  sizeOptimization: boolean;
  totals: {
    counts: Record<'pending' | Status, number>;
    savedBytes: number;
    total: number;
    totalBytes: number;
  };
};

export type PendingResult = {
  failed: number;
  processed: number;
  remaining: number;
  savedBytes: number;
  stopped: string | null;
};
