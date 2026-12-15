import type { StrapiApp } from '@strapi/strapi/admin';

import { Initializer } from './components/Initializer';
import { PluginIcon } from './components/PluginIcon';
import { PLUGIN_ID } from './pluginId';
import en from './translations/en.json';
import { getTranslation } from './utils/getTranslation';

const plugin: StrapiApp['appPlugins'][string] = {
  register(app) {
    app.addMenuLink({
      to: `plugins/${PLUGIN_ID}`,
      icon: PluginIcon,
      intlLabel: { id: getTranslation('plugin.name'), defaultMessage: 'Compressor' },
      Component: () => import('./pages/HomePage'),
      permissions: [{ action: `plugin::${PLUGIN_ID}.read`, subject: null }],
    });

    app.registerPlugin({
      id: PLUGIN_ID,
      initializer: Initializer,
      isReady: false,
      name: PLUGIN_ID,
    });
  },

  async registerTrads({ locales }: { locales: string[] }) {
    return locales.map((locale) => ({
      data:
        locale === 'en'
          ? Object.fromEntries(Object.entries(en).map(([key, text]) => [getTranslation(key), text]))
          : {},
      locale,
    }));
  },
};

export default plugin;
