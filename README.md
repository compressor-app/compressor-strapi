# Compressor for Strapi

[![npm](https://img.shields.io/npm/v/@compressor-app/strapi-plugin.svg)](https://www.npmjs.com/package/@compressor-app/strapi-plugin) [![CI](https://github.com/compressor-app/compressor-strapi/actions/workflows/ci.yml/badge.svg)](https://github.com/compressor-app/compressor-strapi/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Try Compressor free.** Every account starts with 200 MB of compression and full API access. No credit card needed. [Create a free account](https://app.compressor.app/signup?utm_source=github&utm_medium=readme&utm_campaign=compressor-strapi)

[![Watch the 32-second video: Compressor for Strapi](https://compressor.app/assets/images/videos/strapi-play.jpg)](https://compressor.app/videos/strapi)

The official [Strapi](https://strapi.io) plugin for the [Compressor API](https://compressor.app/docs/api/getting-started).
Files are compressed when they are uploaded to the media library: the file itself, its thumbnail and every responsive format Strapi generates. Images, PDF documents, audio and video.

- **On upload.** A file is compressed before it is stored. An upload never fails because of the plugin: if a file cannot be compressed, it is stored as it is and the reason is recorded.
- **Formats too.** The thumbnail and the `small`, `medium` and `large` formats are the files your pages serve. Each of them is compressed, not only the original.
- **With your storage provider.** The plugin makes files smaller before the upload provider stores them, so it needs no configuration for local, S3, Cloudinary or another provider.
- **In the admin panel.** A Compressor page with what was saved, what is left of your quota, and every file with its result.
- **Existing files.** One button compresses the files you already have. URLs stay the same, and no job runner is needed.

## Requirements

- Strapi 5 (the tests run on 5.66)
- A Compressor API key

## Installation

```sh
npm install @compressor-app/strapi-plugin
```

Give it your API key, which is on the API Keys page of the [dashboard](https://app.compressor.app), in the environment of your project:

```ini
COMPRESSOR_API_KEY=your-api-key
```

Build the admin panel and start Strapi:

```sh
npm run build
npm run develop
```

That is all: new uploads are compressed from now on. Without an API key files are stored as they are.

**Turn off Strapi's own size optimization.** Strapi can reduce the quality of images before they are stored, and this is on in a new project. With both on, an image loses quality twice. Turn off **Size optimization** under Settings, Media Library.

## Options

Every option is optional. Set them in `config/plugins.ts` (or `.js`):

```ts
export default ({ env }) => ({
  compressor: {
    enabled: true,
    config: {
      // Compression per kind of file: 'medium', 'high' or 'ultra', or false
      // to leave that kind alone.
      image: 'high',
      document: 'high',
      audio: 'high',
      video: false,

      // Also compress the thumbnail and the responsive formats.
      responsiveFormats: true,

      // Compress files when they are uploaded. With false, files are only
      // compressed from the admin panel.
      onUpload: true,

      // The longest an upload waits for one file, in milliseconds.
      timeout: 120_000,

      // Defaults to the environment variable COMPRESSOR_API_KEY.
      apiKey: env('COMPRESSOR_API_KEY'),
    },
  },
});
```

Video is off by default, because a video can take minutes and the upload waits for it. Videos can still be compressed one by one from the admin panel.

The format of a file is never changed: a PNG stays a PNG.

## Admin panel

**Compressor** in the main navigation shows:

- what compression saved in total, how many files are compressed, what is left of your quota, and the API key in use,
- **Compress existing files**, which compresses the files that were uploaded before the plugin, a few at a time, with a progress bar. Keep the page open while it runs. You can stop it and continue later. If your quota runs out it stops, and the files that are left stay "Not compressed",
- every file of the media library with its result: compressed, already optimal, skipped, failed (with the reason) or not compressed. A file that is not compressed has a button to compress it now.

### Permissions

Super admins see the page. For other roles, allow it under Settings, Roles, Plugins, Compressor: **Read** shows the page, **Compress files** allows the buttons.

## How it works

Strapi hands every file it stores, including each generated format, to its upload provider. The plugin sits right before that step, sends the file to the API and passes the smaller result on. Formats are generated from the original file, not from the compressed one.

When an existing file is compressed, it is read from your storage and written back under the same name. If a CDN caches your files, it serves the old ones until they expire or you purge them.

The result is kept in the plugin's own table, `compressor_files`. Nothing is added to what the upload API returns. The sizes of a file and its formats are the sizes after compression.

A file that the browser sends straight to storage, without going through Strapi, is not compressed.

## Development

```sh
npm install
npm test            # builds the plugin and runs it inside a real Strapi with SQLite; the API is replaced by a stand-in
npm run build
npm run dev:admin   # creates a local administrator, see package.json for the sign-in
npm run dev         # the admin panel on http://localhost:1337/admin, with COMPRESSOR_API_KEY from dev/.env
```

With `DATABASE_URL` set, the tests and the development app use that Postgres database.

## Support

Questions and bug reports are welcome in this repository's issues, or write to support@compressor.app. The plugin is built and maintained by the team behind Compressor.

## License

MIT. See [LICENSE](LICENSE).
