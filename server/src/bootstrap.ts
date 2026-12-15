import type { Core } from '@strapi/strapi';

import { FILE_UID, PLUGIN_ID } from './constants';
import { messageOf } from './core/compress';

const bootstrap = async ({ strapi }: { strapi: Core.Strapi }) => {
  await (strapi.service('admin::permission') as any).actionProvider.registerMany([
    { section: 'plugins', displayName: 'Read', uid: 'read', pluginName: PLUGIN_ID },
    { section: 'plugins', displayName: 'Compress files', uid: 'compress', pluginName: PLUGIN_ID },
  ]);

  const { compressor, records } = strapi.plugin(PLUGIN_ID).services as any;

  // The record is extra information: failing to write it must not fail the upload.
  const quietly = async (task: () => Promise<unknown>) => {
    try {
      await task();
    } catch (error) {
      strapi.log.warn(`Compressor: the result could not be recorded: ${messageOf(error)}`);
    }
  };

  const afterWrite = async ({ params, result }: any) => {
    const data = params?.data;

    if (!data || !result?.documentId) return;

    const outcome = compressor.outcomeOf(data);

    if (outcome) {
      await quietly(() => records.save(result.documentId, outcome));
    } else if (data.hash && data.mime) {
      // New bytes that were not processed: what was recorded is about the old ones.
      await quietly(() => records.remove(result.documentId));
    }
  };

  strapi.db.lifecycles.subscribe({
    models: [FILE_UID],
    afterCreate: afterWrite,
    afterUpdate: afterWrite,
    async afterDelete({ result }: any) {
      if (result?.documentId) await quietly(() => records.remove(result.documentId));
    },
  } as any);

  if (!compressor.getClient()) {
    strapi.log.warn(
      'Compressor: no API key is set, so files are stored as they are. Set COMPRESSOR_API_KEY.',
    );
  }
};

export default bootstrap;
