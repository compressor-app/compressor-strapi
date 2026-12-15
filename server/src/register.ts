import type { Core } from '@strapi/strapi';

import type { UploadFile } from './types';

import { PLUGIN_ID } from './constants';

/**
 * Every file Strapi stores goes through the `provider` service of the upload
 * plugin, so this works with every storage provider.
 */
const register = ({ strapi }: { strapi: Core.Strapi }) => {
  (strapi.get('services') as any).extend('plugin::upload.provider', (provider: any) => {
    const store = (file: UploadFile, send: (file: UploadFile) => Promise<unknown>) =>
      strapi.plugin(PLUGIN_ID).service('compressor').store(file, send);

    return {
      ...provider,
      upload: (file: UploadFile) => store(file, (ready) => provider.upload(ready)),
      ...(provider.replace && {
        replace: (file: UploadFile, old: UploadFile) =>
          store(file, (ready) => provider.replace(ready, old)),
      }),
    };
  });
};

export default register;
