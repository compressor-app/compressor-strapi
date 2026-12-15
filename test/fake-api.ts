import type { AddressInfo } from 'node:net';

import { createServer } from 'node:http';

type Call = { compression: unknown; filename: string; size: number };

/**
 * A stand-in for the Compressor API, for the real SDK to talk to. It answers
 * with the first half of every file, so a result is not a valid image: if
 * Strapi generated a format from a compressed file, the upload would fail.
 */
export const startFakeApi = async () => {
  const files = new Map<string, Buffer>();
  const state = {
    calls: [] as Call[],
    files,
    /** How many uploads to accept before the quota is used up. */
    allowance: Infinity,
    mode: 'half' as 'error' | 'half' | 'hang' | 'same',
    url: '',
  };

  const server = createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    const { pathname } = new URL(req.url!, state.url);

    if (pathname.startsWith('/files/')) {
      const file = files.get(decodeURIComponent(pathname.slice(7)));

      res.writeHead(file ? 200 : 404);
      res.end(file);
      return;
    }

    if (pathname === '/v1/account') {
      send(200, {
        id: 'req',
        account: { id: 'acc', max_file_size: null },
        key: { name: 'test', prefix: 'abcd1234' },
        quota: { limit: 1000, remaining: 400, resets_at: null, used: 600 },
      });
      return;
    }

    const chunks: Buffer[] = [];

    for await (const chunk of req) chunks.push(chunk as Buffer);

    const form = await new Response(Buffer.concat(chunks), {
      headers: { 'Content-Type': req.headers['content-type']! },
    }).formData();
    const entries = [...form.entries()];
    const file = entries.find(([, value]) => typeof value !== 'string')![1] as File;
    const bytes = Buffer.from(await file.arrayBuffer());

    state.calls.push({
      compression: entries.filter(([, value]) => typeof value === 'string'),
      filename: file.name,
      size: bytes.length,
    });

    if (state.mode === 'hang') return;
    if (state.mode === 'error') return send(422, { message: 'The file is damaged.' });
    if (state.calls.length > state.allowance)
      return send(402, { message: 'Your quota is used up.' });

    const output = state.mode === 'same' ? bytes : bytes.subarray(0, Math.floor(bytes.length / 2));
    const id = `job-${state.calls.length}`;

    files.set(id, output);
    send(200, {
      id,
      input: { mime: file.type, size: bytes.length },
      output: { mime: file.type, size: output.length },
      url: `${state.url}/files/${id}`,
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    ...{ state },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};
