module.exports = ({ env }) => ({ level: env('NODE_ENV') === 'test' ? 'error' : 'info' });
