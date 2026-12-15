// Throwaway values: this app exists only for development and tests.
module.exports = () => ({
  auth: { secret: 'dev-only' },
  apiToken: { salt: 'dev-only' },
  transfer: { token: { salt: 'dev-only' } },
  secrets: { encryptionKey: 'dev-only-dev-only-dev-only-dev-0' },
  flags: { nps: false, promoteEE: false },
});
