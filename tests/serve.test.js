// @ts-check
/**
 * @license
 * Copyright 2026 Yonggang Wang
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */


import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createServer, resolvePath} from '../scripts/serve.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

describe('resolvePath', () => {
  it('maps URLs to files under the root', () => {
    expect(resolvePath('/r', '/')).toBe(path.join('/r', 'index.html'));
    expect(resolvePath('/r', '/a/b.js?v=1')).toBe(path.join('/r', 'a/b.js'));
    expect(resolvePath('/r', '/a%20b.js')).toBe(path.join('/r', 'a b.js'));
  });

  it.each([
    '/../secret', '/a/../../secret', '/%2e%2e/secret', '/..%2fsecret',
    '/..%5csecret', '/.git/config', '/a/.env', '/%00', '/%zz', 'secret',
  ])('rejects %s', (url) => {
    expect(resolvePath('/r', url)).toBeNull();
  });
});

describe('createServer', () => {
  const server = createServer(ROOT);
  let port = 0;

  beforeAll(async () => {
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve(undefined));
    });
    const address = server.address();
    if (address && typeof address === 'object') port = address.port;
  });

  afterAll(() => {
    server.close();
  });

  /**
   * Sends a request without the URL normalization that fetch() performs.
   * @param {string} url The raw request path.
   * @param {string} method The HTTP method.
   * @return {Promise<{status?: number, type?: string, body: string}>}
   */
  function request(url, method = 'GET') {
    return new Promise((resolve, reject) => {
      http.request({
        host: '127.0.0.1', port, path: url, method, agent: false,
      }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => body += chunk);
        res.on('end', () => resolve({
          status: res.statusCode,
          type: res.headers['content-type'],
          body,
        }));
      }).on('error', reject).end();
    });
  }

  it('serves index.html at the root', async () => {
    const res = await request('/');
    expect(res.status).toBe(200);
    expect(res.type).toBe('text/html; charset=utf-8');
    expect(res.body).toBe(fs.readFileSync(path.join(ROOT, 'index.html'),
        'utf8'));
  });

  it.each([
    ['/src/meowlang.js', 'text/javascript; charset=utf-8'],
    ['/css/style.css', 'text/css; charset=utf-8'],
    ['/examples/cat.zh.meow', 'text/plain; charset=utf-8'],
  ])('serves %s as %s', async (url, type) => {
    const res = await request(url);
    expect(res.status).toBe(200);
    expect(res.type).toBe(type);
  });

  it('omits the body for HEAD requests', async () => {
    const res = await request('/', 'HEAD');
    expect(res.status).toBe(200);
    expect(res.body).toBe('');
  });

  it.each(['/missing.html', '/src', '/../package.json', '/.gitignore'])(
      'returns 404 for %s', async (url) => {
        expect((await request(url)).status).toBe(404);
      });

  it('rejects other methods', async () => {
    expect((await request('/', 'POST')).status).toBe(405);
  });
});
