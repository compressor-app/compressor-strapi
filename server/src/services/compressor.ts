import type { Core } from '@strapi/strapi';

import { Compressor } from '@compressor-app/sdk';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { Level, Outcome, PluginConfig, RecordData, UploadFile } from '../types';

import { compressFile, isAccountError, messageOf } from '../core/compress';
import { kindOf } from '../core/kinds';
import { summarize } from '../core/summary';
import { FILE_UID, PLUGIN_ID } from '../constants';

/** Where the outcome travels on a file object until the file is in the database. */
export const OUTCOME = Symbol.for('compressor.outcome');

/** Properties of a file object that belong to one upload, not to the file. */
const TRANSIENT = new Set(['buffer', 'filepath', 'getStream', 'stream']);

const BUSY_MESSAGE = 'This file is being compressed already.';

const skipped = (size: number): Outcome => ({
  changed: false,
  originalSize: size,
  size,
  skipped: true,
});

const compressor = ({ strapi }: { strapi: Core.Strapi }) => {
  const busy = new Set<string>();
  let client: { instance: Compressor; key: string } | null = null;

  const config = () => strapi.config.get(`plugin::${PLUGIN_ID}`) as PluginConfig;

  const getClient = (): Compressor | null => {
    const { apiKey, baseUrl } = config();

    if (!apiKey) return null;

    const key = `${apiKey}|${baseUrl ?? ''}`;

    if (client?.key !== key) {
      client = { instance: new Compressor({ apiKey, ...(baseUrl ? { baseUrl } : {}) }), key };
    }

    return client.instance;
  };

  const inTmpDir = async <T>(task: (directory: string) => Promise<T>): Promise<T> => {
    const directory = await mkdtemp(path.join(tmpdir(), 'strapi-compressor-'));

    try {
      return await task(directory);
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  };

  /** A file object that a provider can store, with its bytes read from `filepath`. */
  const fileAt = (file: UploadFile, filepath: string, size: number): UploadFile => ({
    ...file,
    filepath,
    getStream: () => createReadStream(filepath),
    // Strapi keeps sizes in kilobytes of 1000 bytes, with two decimals.
    size: Math.round((size / 1000) * 100) / 100,
    sizeInBytes: size,
  });

  /**
   * Called for every file Strapi is about to store: an upload, its thumbnail
   * and its responsive formats. `send` hands a file to the storage provider.
   * Whatever goes wrong here, the file is stored as it came.
   */
  const store = async (file: UploadFile, send: (file: UploadFile) => Promise<unknown>) => {
    const { onUpload, responsiveFormats, timeout, ...levels } = config();

    // Only the main file knows its folder. Formats are named after their size.
    const isFormat = !('folderPath' in file);

    if (!onUpload || (isFormat && !responsiveFormats)) {
      await send(file);
      return;
    }

    const size = file.sizeInBytes ?? Math.round(file.size * 1000);
    const kind = kindOf(file.mime);
    const level = kind && levels[kind];
    const api = getClient();

    // Nothing is recorded without a key, so the file counts as not compressed
    // yet and "Compress existing files" picks it up later.
    if (!api) {
      await send(file);
      return;
    }

    if (!kind || !level || !(file.filepath || file.getStream)) {
      await send(file);
      file[OUTCOME] = skipped(size);
      return;
    }

    await inTmpDir(async (directory) => {
      const target = path.join(directory, 'compressed');
      let outcome: Outcome;

      try {
        let source = file.filepath;

        if (!source) {
          source = path.join(directory, 'original');
          await pipeline(file.getStream!(), createWriteStream(source));
        }

        outcome = await compressFile({
          client: api,
          filename: `${file.hash}${file.ext ?? ''}`,
          kind,
          level,
          source,
          target,
          timeout,
        });
      } catch (error) {
        outcome = { changed: false, error: messageOf(error), originalSize: size, size };
        strapi.log.warn(`Compressor: ${file.name} was not compressed: ${outcome.error}`);
      }

      if (!outcome.changed) {
        await send(file);
        file[OUTCOME] = outcome;
        return;
      }

      // Strapi generates the formats from the main file while it is being
      // stored, so `file` must keep pointing at the original. The provider gets
      // a copy, and what it sets on that copy (the URL, its metadata) is taken over.
      const smaller = fileAt(file, target, outcome.size);
      const before = { ...smaller };

      await send(smaller);

      for (const key of Object.keys(smaller)) {
        if (!TRANSIENT.has(key) && smaller[key] !== before[key]) file[key] = smaller[key];
      }

      file.size = smaller.size;
      file.sizeInBytes = smaller.sizeInBytes;
      file[OUTCOME] = outcome;
      delete file.filepath;
    });
  };

  /** What to record for a file that was just written to the database, if it was processed. */
  const outcomeOf = (data: UploadFile): RecordData | null => {
    const main = data[OUTCOME] as Outcome | undefined;

    if (!main) return null;

    const formats = Object.values(data.formats ?? {})
      .map((format) => format[OUTCOME] as Outcome | undefined)
      .filter((outcome): outcome is Outcome => Boolean(outcome));

    return summarize(main, formats);
  };

  /** Copies a stored file to `target`: from the public folder, or over its URL. */
  const download = async (file: UploadFile, target: string) => {
    if (!file.url) throw new Error('The file has no URL.');

    if (file.url.startsWith('/')) {
      const root = path.resolve(strapi.dirs.static.public);
      const source = path.resolve(root, `.${decodeURI(file.url)}`);

      if (!source.startsWith(root + path.sep))
        throw new Error('The file is outside the public folder.');

      await pipeline(createReadStream(source), createWriteStream(target));
      return;
    }

    const response = await fetch(file.url);

    if (!response.ok || !response.body) {
      throw new Error(`The file could not be read from storage (HTTP ${response.status}).`);
    }

    await pipeline(Readable.fromWeb(response.body as any), createWriteStream(target));
  };

  /** Stores `file` in the place of `old`, which has the same name and extension. */
  const overwrite = async (file: UploadFile, old: UploadFile) => {
    const { provider } = strapi.plugin('upload') as any;

    // A provider without a replace method writes to a name made of the hash
    // and the extension, so the same name overwrites the old file. Deleting
    // first, as Strapi does, would lose the file if the upload then failed.
    if (
      typeof provider.replaceStream === 'function' ||
      typeof provider.uploadStream === 'function'
    ) {
      file.stream = file.getStream!();
      await (typeof provider.replaceStream === 'function'
        ? provider.replaceStream(file, old)
        : provider.uploadStream(file));
    } else {
      const chunks: Buffer[] = [];

      for await (const chunk of file.getStream!()) chunks.push(Buffer.from(chunk as Buffer));

      file.buffer = Buffer.concat(chunks);
      await (typeof provider.replace === 'function'
        ? provider.replace(file, old)
        : provider.upload(file));
    }
  };

  /**
   * Compresses a file that is already in the media library, with its formats.
   * `force` also compresses kinds of files that are turned off for uploads.
   * With `bulk`, a problem with the account is thrown instead of recorded, so
   * the files that are left stay "not compressed yet".
   */
  const processStored = async (
    id: number,
    { bulk = false, force = false }: { bulk?: boolean; force?: boolean } = {},
  ): Promise<RecordData> => {
    const records = strapi.plugin(PLUGIN_ID).service('records');
    const file: UploadFile | null = await strapi.db.query(FILE_UID).findOne({ where: { id } });

    if (!file) throw new Error('The file does not exist.');

    const { documentId } = file;

    if (busy.has(documentId)) throw new Error(BUSY_MESSAGE);

    busy.add(documentId);

    try {
      const result = await processFile(file, force);

      await records.save(documentId, result);
      return result;
    } catch (error) {
      if (bulk && isAccountError(error)) throw error;

      const result: RecordData = { error: messageOf(error), status: 'failed' };

      await records.save(documentId, result);
      return result;
    } finally {
      busy.delete(documentId);
    }
  };

  const processFile = async (file: UploadFile, force: boolean): Promise<RecordData> => {
    const { responsiveFormats, timeout, ...levels } = config();
    const uploadConfig = strapi.config.get('plugin::upload') as { provider?: string };
    const api = getClient();
    const kind = kindOf(file.mime);
    const level: Level | false = kind ? levels[kind] || (force ? 'high' : false) : false;

    if (!api) throw new Error('No API key is set.');
    if (!kind || !level) return { status: 'skipped' };

    if (file.provider !== (uploadConfig.provider ?? 'local')) {
      return {
        error: `The file is stored with another provider (${file.provider}).`,
        status: 'skipped',
      };
    }

    // With a private bucket, the URLs have to be signed before they can be read.
    const readable: UploadFile = await strapi
      .plugin('upload')
      .service('file')
      .signFileUrls({ ...file });

    return inTmpDir(async (directory) => {
      const replaceOne = async (
        key: string,
        stored: UploadFile,
        source: UploadFile,
      ): Promise<{ outcome: Outcome; updated: UploadFile | null }> => {
        const original = path.join(directory, `${key}-original`);
        const target = path.join(directory, `${key}-compressed`);

        await download(source, original);

        const outcome = await compressFile({
          client: api,
          filename: `${stored.hash}${stored.ext ?? ''}`,
          kind,
          level,
          source: original,
          target,
          timeout,
        });

        if (!outcome.changed) return { outcome, updated: null };

        const smaller = fileAt(stored, target, outcome.size);

        await overwrite(smaller, stored);

        for (const name of TRANSIENT) delete smaller[name];

        return { outcome, updated: smaller };
      };

      const main = await replaceOne('file', file, readable);
      const formats = { ...file.formats };
      const outcomes: Outcome[] = [];

      for (const [key, format] of Object.entries(responsiveFormats ? formats : {})) {
        try {
          const source = readable.formats?.[key] ?? format;
          const { outcome, updated } = await replaceOne(
            `format-${outcomes.length}`,
            format,
            source,
          );

          outcomes.push(outcome);
          if (updated) formats[key] = updated;
        } catch (error) {
          const size = format.sizeInBytes ?? Math.round((format.size ?? 0) * 1000);

          strapi.log.warn(`Compressor: ${format.name} was not compressed: ${messageOf(error)}`);
          outcomes.push({ changed: false, error: messageOf(error), originalSize: size, size });
        }
      }

      const { updated } = main;

      if (updated || outcomes.some((outcome) => outcome.changed)) {
        await strapi.db.query(FILE_UID).update({
          where: { id: file.id },
          data: {
            ...(file.formats ? { formats } : {}),
            ...(updated
              ? {
                  previewUrl: updated.previewUrl,
                  provider_metadata: updated.provider_metadata,
                  size: updated.size,
                  url: updated.url,
                }
              : {}),
          },
        });
      }

      return summarize(main.outcome, outcomes);
    });
  };

  return { config, getClient, outcomeOf, processStored, store };
};

export default compressor;
