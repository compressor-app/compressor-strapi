import type { Core } from '@strapi/strapi';

import type { Filter } from '../services/records';

import { FILE_UID, PLUGIN_ID, RECORD_UID } from '../constants';
import { isAccountError, messageOf } from '../core/compress';
import { kindOf } from '../core/kinds';

const FILTERS: Filter[] = ['all', 'pending', 'compressed', 'unchanged', 'skipped', 'failed'];

const clamp = (value: unknown, fallback: number, max: number) =>
  Math.min(Math.max(Math.trunc(Number(value)) || fallback, 1), max);

const numberOf = (value: unknown) => (value === null || value === undefined ? null : Number(value));

const files = ({ strapi }: { strapi: Core.Strapi }) => {
  const service = (name: string) => strapi.plugin(PLUGIN_ID).service(name) as any;

  const present = (record: any) =>
    record && {
      compressedAt: record.compressedAt,
      compressedSize: numberOf(record.compressedSize),
      error: record.error,
      files: record.files,
      originalSize: numberOf(record.originalSize),
      savedBytes: numberOf(record.savedBytes),
      status: record.status,
      totalBytes: numberOf(record.totalBytes),
    };

  return {
    /** GET /compressor/overview: the account, the totals and the settings. */
    async overview(ctx: any) {
      const { apiKey, baseUrl, ...settings } = service('compressor').config();
      const client = service('compressor').getClient();
      let account: unknown = null;
      let accountError: string | null = null;

      if (client) {
        try {
          const { key, quota } = await client.account.get();

          account = { key: { name: key.name, prefix: key.prefix }, quota };
        } catch (error) {
          accountError = messageOf(error);
        }
      }

      const upload = (await strapi.plugin('upload').service('upload').getSettings()) ?? {};

      ctx.body = {
        account,
        accountError,
        hasKey: Boolean(client),
        settings,
        sizeOptimization: Boolean(upload.sizeOptimization),
        totals: await service('records').totals(),
      };
    },

    /** GET /compressor/files: the media library with what is recorded for each file. */
    async find(ctx: any) {
      const { query } = ctx;
      const filter: Filter = FILTERS.includes(query.status) ? query.status : 'all';
      const page = clamp(query.page, 1, 1_000_000);
      const pageSize = clamp(query.pageSize, 10, 100);

      const [total, ids] = await Promise.all([
        service('records').count(filter),
        service('records').ids(filter, { limit: pageSize, offset: (page - 1) * pageSize }),
      ]);

      const found = await strapi.db.query(FILE_UID).findMany({ where: { id: { $in: ids } } });
      const rows = await strapi.db.query(RECORD_UID).findMany({
        where: { fileDocumentId: { $in: found.map((file: any) => file.documentId) } },
      });

      const results = await Promise.all(
        ids
          .map((id: number) => found.find((file: any) => file.id === id))
          .filter(Boolean)
          .map(async (file: any) => {
            const signed = await strapi.plugin('upload').service('file').signFileUrls(file);
            const record = rows.find((row: any) => row.fileDocumentId === file.documentId);

            return {
              id: file.id,
              kind: kindOf(file.mime),
              mime: file.mime,
              name: file.name,
              record: present(record) ?? null,
              size: Math.round(Number(file.size) * 1000),
              thumbnail: file.mime?.startsWith('image/')
                ? (signed.formats?.thumbnail?.url ?? signed.url)
                : null,
            };
          }),
      );

      ctx.body = {
        pagination: { page, pageCount: Math.ceil(total / pageSize), pageSize, total },
        results,
      };
    },

    /** POST /compressor/files/:id/compress: compresses one file now. */
    async compress(ctx: any) {
      const id = Number(ctx.params.id);

      if (!service('compressor').getClient()) return ctx.badRequest('No API key is set.');

      const file = Number.isInteger(id)
        ? await strapi.db.query(FILE_UID).findOne({ where: { id } })
        : null;

      if (!file) return ctx.notFound('The file does not exist.');

      // Compressing a compressed file again would only cost quality.
      if ((await service('records').find(file.documentId))?.status === 'compressed') {
        return ctx.badRequest('The file is compressed already.');
      }

      ctx.body = await service('compressor').processStored(id, { force: true });
    },

    /**
     * POST /compressor/compress-pending: compresses the next few files that were
     * never processed and says how many are left. The admin panel calls it until
     * nothing is left, so no job runner is needed.
     */
    async compressPending(ctx: any) {
      if (!service('compressor').getClient()) return ctx.badRequest('No API key is set.');

      const limit = clamp(ctx.request.body?.limit, 2, 10);
      const ids: number[] = await service('records').ids('pending', { limit });
      const result = { failed: 0, processed: 0, savedBytes: 0, stopped: null as string | null };

      for (const id of ids) {
        try {
          const record = await service('compressor').processStored(id, { bulk: true });

          if (record.status === 'failed') {
            result.failed += 1;
          } else {
            result.processed += 1;
            result.savedBytes += record.savedBytes ?? 0;
          }
        } catch (error) {
          // Busy: another request has this file. Otherwise no other file would work either.
          if (isAccountError(error)) {
            result.stopped = messageOf(error);
            break;
          }
        }
      }

      ctx.body = { ...result, remaining: await service('records').count('pending') };
    },
  };
};

export default files;
