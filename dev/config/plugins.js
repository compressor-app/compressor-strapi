const path = require('path');

module.exports = ({ env }) => ({
  compressor: {
    enabled: true,
    resolve: path.join(__dirname, '..', '..'),
    // The tests put a stand-in for the API here.
    config: {
      baseUrl: env('COMPRESSOR_BASE_URL') || undefined,
      timeout: env.int('COMPRESSOR_TIMEOUT', 120_000),
    },
  },
  'users-permissions': { config: { jwtSecret: 'dev-only' } },
});
