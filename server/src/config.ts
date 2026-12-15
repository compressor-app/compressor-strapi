import { KINDS, LEVELS } from './constants';

export default {
  default: () => ({
    apiKey: process.env.COMPRESSOR_API_KEY,
    audio: 'high',
    document: 'high',
    image: 'high',
    onUpload: true,
    responsiveFormats: true,
    timeout: 120_000,
    video: false,
  }),
  validator(config: Record<string, unknown>) {
    for (const kind of KINDS) {
      const level = config[kind];

      if (level !== false && !LEVELS.includes(level as never)) {
        throw new Error(
          `compressor: "${kind}" must be 'medium', 'high', 'ultra' or false, not ${JSON.stringify(level)}`,
        );
      }
    }

    for (const name of ['onUpload', 'responsiveFormats']) {
      if (typeof config[name] !== 'boolean') {
        throw new Error(`compressor: "${name}" must be true or false`);
      }
    }

    if (typeof config.timeout !== 'number' || !(config.timeout > 0)) {
      throw new Error('compressor: "timeout" must be a number of milliseconds');
    }
  },
};
