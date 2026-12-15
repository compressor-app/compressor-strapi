import type { Core } from '@strapi/strapi';

import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { startFakeApi } from './fake-api';

// A Strapi application loads the CommonJS build.
const { createStrapi } = createRequire(__filename)(
  '@strapi/strapi',
) as typeof import('@strapi/strapi');

const appDir = path.resolve(__dirname, '../dev');
const uploads = path.join(appDir, 'public/uploads');
const PORT = 14337;
const BASE = `http://127.0.0.1:${PORT}`;

let api: Awaited<ReturnType<typeof startFakeApi>>;
let strapi: Core.Strapi;
let scratch: string;
let photo: Buffer;
let token = '';

const bytes = (kilobytes: number) => Math.round(kilobytes * 1000);
const recordOf = (file: any) =>
  strapi.db
    .query('plugin::compressor.record')
    .findOne({ where: { fileDocumentId: file.documentId } });
const reread = (file: any) =>
  strapi.db.query('plugin::upload.file').findOne({ where: { id: file.id } });
const onDisk = async (file: any) =>
  (await fs.stat(path.join(uploads, `${file.hash}${file.ext}`))).size;
const configure = (name: string, value: unknown) =>
  strapi.config.set(`plugin::compressor.${name}`, value);

const input = async (name: string, data: Buffer, mimetype: string) => {
  const filepath = path.join(scratch, `${Math.random()}-${name}`);

  await fs.writeFile(filepath, data);

  return { filepath, mimetype, originalFilename: name, size: data.length };
};

const upload = async (name: string, data: Buffer, mimetype: string): Promise<any> => {
  const [file] = await strapi
    .plugin('upload')
    .service('upload')
    .upload({ data: { fileInfo: {} }, files: await input(name, data, mimetype) });

  return file;
};

const admin = async (method: string, route: string, body?: unknown, auth = token) => {
  const response = await fetch(`${BASE}${route}`, {
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      'Content-Type': 'application/json',
      ...(auth && { Authorization: `Bearer ${auth}` }),
    },
    method,
  });

  return { body: (await response.json()) as any, status: response.status };
};

/** Uploads a file the way it would have been before the plugin was installed. */
const uploadBefore = async (name: string, data = photo, mimetype = 'image/jpeg') => {
  configure('onUpload', false);

  try {
    return await upload(name, data, mimetype);
  } finally {
    configure('onUpload', true);
  }
};

beforeAll(async () => {
  api = await startFakeApi();
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'compressor-test-'));
  photo = await sharp({
    create: {
      background: '#3366cc',
      channels: 3,
      height: 900,
      noise: { mean: 128, sigma: 30, type: 'gaussian' },
      width: 1200,
    },
  })
    .jpeg({ quality: 90 })
    .toBuffer();

  Object.assign(process.env, {
    COMPRESSOR_API_KEY: 'test-key',
    COMPRESSOR_BASE_URL: api.state.url,
    DATABASE_FILENAME: '.tmp/test.db',
    NODE_ENV: 'test',
    PORT: String(PORT),
    STRAPI_TELEMETRY_DISABLED: 'true',
  });

  await fs.rm(path.join(appDir, '.tmp/test.db'), { force: true });
  await fs.mkdir(path.join(appDir, '.tmp'), { recursive: true });

  strapi = createStrapi({ appDir, distDir: appDir, serveAdminPanel: false });
  await strapi.start();

  const registered = await admin('POST', '/admin/register-admin', {
    email: 'admin@example.com',
    firstname: 'Test',
    password: 'Throwaway-1234',
  });

  token = registered.body.data.token ?? registered.body.data.accessToken;

  await strapi
    .plugin('upload')
    .service('upload')
    .setSettings({ autoOrientation: false, responsiveDimensions: true, sizeOptimization: false });
});

afterAll(async () => {
  const files = await strapi.db.query('plugin::upload.file').findMany();

  for (const file of files) {
    for (const item of [file, ...Object.values(file.formats ?? {})] as any[]) {
      await fs.rm(path.join(uploads, `${item.hash}${item.ext}`), { force: true });
    }
  }

  // Strapi removes every listener of the process, and Vitest needs its own.
  const listeners = process.listeners('message');

  await strapi.destroy();
  for (const listener of listeners) process.on('message', listener);
  api.close();
  await fs.rm(scratch, { force: true, recursive: true });
});

beforeEach(() => {
  Object.assign(api.state, { allowance: Infinity, calls: [], mode: 'half' });
});

describe('uploads', () => {
  test('a file and every format are compressed before they are stored', async () => {
    const file = await upload('photo.jpg', photo, 'image/jpeg');
    const formats = Object.values(file.formats) as any[];

    // thumbnail, small, medium and large
    expect(formats).toHaveLength(4);
    expect(api.state.calls).toHaveLength(5);
    expect(api.state.calls.map((call) => call.size)).toContain(photo.length);

    expect(await onDisk(file)).toBe(Math.floor(photo.length / 2));
    expect(bytes(file.size)).toBeCloseTo(Math.floor(photo.length / 2), -2);
    expect([file.width, file.height]).toEqual([1200, 900]);
    expect(file.url).toBe(`/uploads/${file.hash}.jpg`);

    for (const format of formats) {
      expect(await onDisk(format)).toBe(format.sizeInBytes);
      expect(format.url).toBe(`/uploads/${format.hash}.jpg`);
    }

    expect(file.formats.small.width).toBe(500);

    const sent = api.state.calls.reduce((sum, call) => sum + call.size, 0);
    const record = await recordOf(file);

    expect(record).toMatchObject({ error: null, files: 5, status: 'compressed' });
    expect(Number(record.originalSize)).toBe(photo.length);
    expect(Number(record.totalBytes)).toBe(sent);
    expect(Number(record.savedBytes) / sent).toBeCloseTo(0.5, 2);
  });

  test('nothing internal ends up in the file that the API returns', async () => {
    const file = await reread(await upload('clean.jpg', photo, 'image/jpeg'));

    expect(Object.keys(file.formats.small).sort()).toEqual(
      [
        'ext',
        'hash',
        'height',
        'mime',
        'name',
        'path',
        'size',
        'sizeInBytes',
        'url',
        'width',
      ].sort(),
    );
    expect(JSON.stringify(file)).not.toContain('compressor');
  });

  test('a file that cannot be made smaller is stored as it came', async () => {
    api.state.mode = 'same';

    const file = await upload('same.jpg', photo, 'image/jpeg');

    expect(await onDisk(file)).toBe(photo.length);
    expect(await recordOf(file)).toMatchObject({ files: 0, status: 'unchanged' });
  });

  test('an upload does not fail when the API does', async () => {
    api.state.mode = 'error';

    const file = await upload('damaged.jpg', photo, 'image/jpeg');

    expect(await onDisk(file)).toBe(photo.length);
    expect(await recordOf(file)).toMatchObject({ error: 'The file is damaged.', status: 'failed' });
  });

  test('an upload does not wait longer than the timeout', async () => {
    api.state.mode = 'hang';
    configure('timeout', 300);

    try {
      const started = Date.now();
      const file = await upload('slow.pdf', Buffer.from('%PDF-1.4 slow'), 'application/pdf');

      expect(Date.now() - started).toBeLessThan(3000);
      expect((await recordOf(file)).error).toContain('longer than 0.3 seconds');
    } finally {
      configure('timeout', 120_000);
    }
  });

  test('a PDF is compressed, a text file and a video are left alone', async () => {
    const pdf = await upload('file.pdf', Buffer.alloc(4000, 'a'), 'application/pdf');
    const text = await upload('notes.txt', Buffer.from('hello'), 'text/plain');
    const video = await upload('clip.mp4', Buffer.alloc(4000, 1), 'video/mp4');

    expect(await recordOf(pdf)).toMatchObject({ files: 1, status: 'compressed' });
    expect(await recordOf(text)).toMatchObject({ status: 'skipped' });
    expect(await recordOf(video)).toMatchObject({ status: 'skipped' });
    expect(api.state.calls).toHaveLength(1);
  });

  test('without an API key files are stored and stay "not compressed yet"', async () => {
    configure('apiKey', undefined);

    try {
      const file = await upload('nokey.jpg', photo, 'image/jpeg');

      expect(await onDisk(file)).toBe(photo.length);
      expect(await recordOf(file)).toBeNull();
      await strapi.plugin('upload').service('upload').remove(file);
    } finally {
      configure('apiKey', 'test-key');
    }
  });

  test('formats can be left out', async () => {
    configure('responsiveFormats', false);

    try {
      const file = await upload('only.jpg', photo, 'image/jpeg');

      expect(api.state.calls).toHaveLength(1);
      expect(await recordOf(file)).toMatchObject({ files: 1 });
    } finally {
      configure('responsiveFormats', true);
    }
  });
});

describe('changes to a file', () => {
  test('replacing a file compresses the new one', async () => {
    const file = await upload('replace.jpg', photo, 'image/jpeg');
    const other = await sharp(photo).resize(600).jpeg().toBuffer();

    api.state.calls = [];

    const replaced = await strapi
      .plugin('upload')
      .service('upload')
      .replace(file.id, {
        data: { fileInfo: {} },
        file: await input('new.jpg', other, 'image/jpeg'),
      });

    expect(replaced.url).toBe(file.url);
    expect(await onDisk(replaced)).toBe(Math.floor(other.length / 2));
    expect(Number((await recordOf(file)).originalSize)).toBe(other.length);
    expect(api.state.calls.length).toBeGreaterThan(1);
  });

  test('editing the details of a file compresses nothing', async () => {
    const file = await upload('details.jpg', photo, 'image/jpeg');

    api.state.calls = [];
    await strapi
      .plugin('upload')
      .service('upload')
      .updateFileInfo(file.id, { alternativeText: 'A photo' });

    expect(api.state.calls).toHaveLength(0);
    expect(await recordOf(file)).toMatchObject({ status: 'compressed' });
  });

  test('deleting a file deletes its record', async () => {
    const file = await upload('delete.jpg', photo, 'image/jpeg');

    await strapi.plugin('upload').service('upload').remove(file);

    expect(await recordOf(file)).toBeNull();
  });
});

describe('admin panel', () => {
  test('the routes need an administrator', async () => {
    expect((await admin('GET', '/compressor/overview', undefined, '')).status).toBe(401);
    expect((await admin('POST', '/compressor/compress-pending', {}, '')).status).toBe(401);
  });

  test('a stored file is compressed with its formats and keeps its URL', async () => {
    const file = await uploadBefore('existing.jpg');

    expect(await onDisk(file)).toBe(photo.length);

    const { body, status } = await admin('POST', `/compressor/files/${file.id}/compress`);

    expect(status).toBe(200);
    expect(body).toMatchObject({ files: 5, status: 'compressed' });

    const updated = await reread(file);

    expect(updated.url).toBe(file.url);
    expect(updated.documentId).toBe(file.documentId);
    expect(await onDisk(updated)).toBe(Math.floor(photo.length / 2));
    expect(bytes(updated.size)).toBeCloseTo(Math.floor(photo.length / 2), -2);
    expect(await onDisk(updated.formats.small)).toBe(updated.formats.small.sizeInBytes);
    expect(updated.formats.small).not.toHaveProperty('filepath');

    const again = await admin('POST', `/compressor/files/${file.id}/compress`);

    expect(again.status).toBe(400);
    expect(again.body.error.message).toBe('The file is compressed already.');
  });

  test('a video can be compressed on request', async () => {
    const video = await upload('request.mp4', Buffer.alloc(4000, 1), 'video/mp4');
    const { body } = await admin('POST', `/compressor/files/${video.id}/compress`);

    expect(body).toMatchObject({ files: 1, status: 'compressed' });
  });

  test('existing files are compressed until none is left', async () => {
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) await uploadBefore(name);

    const first = await admin('POST', '/compressor/compress-pending', { limit: 2 });

    expect(first.body).toMatchObject({ failed: 0, processed: 2, remaining: 1, stopped: null });

    const second = await admin('POST', '/compressor/compress-pending', { limit: 2 });

    expect(second.body).toMatchObject({ processed: 1, remaining: 0 });
  });

  test('a used up quota stops the run and leaves the files for later', async () => {
    const one = await uploadBefore('quota-1.pdf', Buffer.alloc(4000, 'a'), 'application/pdf');
    const two = await uploadBefore('quota-2.pdf', Buffer.alloc(4000, 'a'), 'application/pdf');

    api.state.allowance = 1;

    const { body } = await admin('POST', '/compressor/compress-pending', { limit: 5 });

    expect(body).toMatchObject({
      failed: 0,
      processed: 1,
      remaining: 1,
      stopped: 'Your quota is used up.',
    });
    expect(await recordOf(one)).toBeNull();
    expect(await recordOf(two)).toMatchObject({ status: 'compressed' });

    api.state.allowance = Infinity;
    expect((await admin('POST', '/compressor/compress-pending', {})).body.remaining).toBe(0);
  });

  test('the overview and the list agree with the files', async () => {
    const { body } = await admin('GET', '/compressor/overview');
    const total = await strapi.db.query('plugin::upload.file').count();

    expect(body.account.key).toEqual({ name: 'test', prefix: 'abcd1234' });
    expect(JSON.stringify(body)).not.toContain('test-key');
    expect(body.totals.total).toBe(total);
    expect(Object.values(body.totals.counts).reduce((a: any, b: any) => a + b, 0)).toBe(total);
    expect(body.totals.savedBytes / body.totals.totalBytes).toBeCloseTo(0.5, 1);

    const failed = await admin('GET', '/compressor/files?status=failed&pageSize=1');

    expect(failed.body.pagination.total).toBe(body.totals.counts.failed);
    expect(failed.body.results).toHaveLength(1);
    expect(failed.body.results[0].record.status).toBe('failed');
  });
});

describe('a storage provider without a replace method', () => {
  test('existing files are read over their URL and overwritten, never deleted first', async () => {
    const upload_ = strapi.plugin('upload') as any;
    const original = upload_.provider;
    const deleted: string[] = [];

    upload_.provider = {
      checkFileSize: () => undefined,
      delete: (file: any) => deleted.push(file.hash),
      getSignedUrl: (file: any) => file,
      isPrivate: () => false,
      async uploadStream(file: any) {
        const chunks: Buffer[] = [];

        for await (const chunk of file.stream) chunks.push(chunk);

        api.state.files.set(`${file.hash}${file.ext}`, Buffer.concat(chunks));
        file.url = `${api.state.url}/files/${file.hash}${file.ext}`;
      },
    };

    try {
      const file = await uploadBefore('remote.jpg');
      const key = `${file.hash}${file.ext}`;

      expect(api.state.files.get(key)?.length).toBe(photo.length);

      const { body } = await admin('POST', `/compressor/files/${file.id}/compress`);

      expect(body).toMatchObject({ files: 5, status: 'compressed' });
      expect(api.state.files.get(key)?.length).toBe(Math.floor(photo.length / 2));
      expect(deleted).toEqual([]);

      const fresh = await upload('remote-new.jpg', photo, 'image/jpeg');

      expect(api.state.files.get(`${fresh.hash}${fresh.ext}`)?.length).toBe(
        Math.floor(photo.length / 2),
      );
      expect(fresh.url).toContain(fresh.hash);
    } finally {
      upload_.provider = original;
    }
  });
});
