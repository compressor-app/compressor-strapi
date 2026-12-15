import type { Core } from '@strapi/strapi';

import type { RecordData, Status } from '../types';

import { FILE_UID, RECORD_UID } from '../constants';

const STATUSES: Status[] = ['compressed', 'unchanged', 'skipped', 'failed'];

export type Filter = 'all' | 'pending' | Status;

/** What is known about each file: reads and writes the plugin's own table. */
const records = ({ strapi }: { strapi: Core.Strapi }) => {
  const table = (uid: string) => strapi.db.metadata.get(uid).tableName;

  /** Files with their record, if any. Files of every storage provider are included. */
  const joined = (filter: Filter = 'all') => {
    const query = (strapi.db.getConnection() as any)
      .from(`${table(FILE_UID)} as file`)
      .leftJoin(`${table(RECORD_UID)} as record`, 'record.file_document_id', 'file.document_id');

    if (filter === 'pending') return query.whereNull('record.id');

    return filter === 'all' ? query : query.where('record.status', filter);
  };

  return {
    async save(fileDocumentId: string, data: RecordData) {
      const values = {
        compressedSize: null,
        error: null,
        files: 0,
        originalSize: null,
        savedBytes: 0,
        totalBytes: 0,
        ...data,
        compressedAt: new Date(),
      };

      const query = strapi.db.query(RECORD_UID);
      const existing = await query.findOne({ where: { fileDocumentId }, select: ['id'] });

      await (existing
        ? query.update({ where: { id: existing.id }, data: values })
        : query.create({ data: { ...values, fileDocumentId } }));
    },

    remove(fileDocumentId: string) {
      return strapi.db.query(RECORD_UID).deleteMany({ where: { fileDocumentId } });
    },

    find(fileDocumentId: string) {
      return strapi.db.query(RECORD_UID).findOne({ where: { fileDocumentId } });
    },

    async count(filter: Filter): Promise<number> {
      const [row] = await joined(filter).count({ total: 'file.id' });

      return Number(row.total);
    },

    async ids(filter: Filter, { limit, offset = 0 }: { limit: number; offset?: number }) {
      const rows = await joined(filter)
        .select('file.id')
        .orderBy('file.id', 'desc')
        .limit(limit)
        .offset(offset);

      return rows.map((row: { id: number }) => row.id) as number[];
    },

    async totals() {
      const rows = await joined()
        .select('record.status')
        .count({ total: 'file.id' })
        .sum({ saved: 'record.saved_bytes', before: 'record.total_bytes' })
        .groupBy('record.status');

      const counts: Record<string, number> = { pending: 0 };
      let total = 0;
      let savedBytes = 0;
      let totalBytes = 0;

      for (const status of STATUSES) counts[status] = 0;

      for (const row of rows) {
        counts[row.status ?? 'pending'] = Number(row.total);
        total += Number(row.total);

        if (row.status === 'compressed') {
          savedBytes = Number(row.saved ?? 0);
          totalBytes = Number(row.before ?? 0);
        }
      }

      return { counts, savedBytes, total, totalBytes };
    },
  };
};

export default records;
