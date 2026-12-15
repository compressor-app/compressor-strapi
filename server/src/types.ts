import type { KINDS, LEVELS } from './constants';

export type Level = (typeof LEVELS)[number];
export type Kind = (typeof KINDS)[number];
export type Status = 'compressed' | 'failed' | 'skipped' | 'unchanged';

export type PluginConfig = {
  apiKey?: string;
  audio: Level | false;
  baseUrl?: string;
  document: Level | false;
  image: Level | false;
  onUpload: boolean;
  responsiveFormats: boolean;
  timeout: number;
  video: Level | false;
};

/** What is recorded about one file of the media library. */
export type RecordData = {
  /** The size of the main file after compression, in bytes. */
  compressedSize?: number | null;
  error?: string | null;
  /** How many files became smaller: the original and its formats. */
  files?: number;
  /** The size of the main file before compression, in bytes. */
  originalSize?: number | null;
  savedBytes?: number;
  status: Status;
  /** The size of the main file and all its formats before compression. */
  totalBytes?: number;
};

/** The outcome for a single stored file: the original, or one format. */
export type Outcome = {
  changed: boolean;
  error?: string;
  originalSize: number;
  size: number;
  skipped?: boolean;
};

/** A file as Strapi's upload plugin passes it to a storage provider. */
export type UploadFile = {
  [key: string | symbol]: any;
  ext?: string;
  filepath?: string;
  formats?: Record<string, UploadFile> | null;
  getStream?: () => NodeJS.ReadableStream;
  hash: string;
  mime: string;
  name: string;
  size: number;
  sizeInBytes?: number;
  url?: string;
};
