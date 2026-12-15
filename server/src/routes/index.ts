const access = (action: 'compress' | 'read') => ({
  policies: [
    'admin::isAuthenticatedAdmin',
    { name: 'admin::hasPermissions', config: { actions: [`plugin::compressor.${action}`] } },
  ],
});

export default {
  admin: {
    type: 'admin',
    routes: [
      { method: 'GET', path: '/overview', handler: 'files.overview', config: access('read') },
      { method: 'GET', path: '/files', handler: 'files.find', config: access('read') },
      {
        method: 'POST',
        path: '/files/:id/compress',
        handler: 'files.compress',
        config: access('compress'),
      },
      {
        method: 'POST',
        path: '/compress-pending',
        handler: 'files.compressPending',
        config: access('compress'),
      },
    ],
  },
};
