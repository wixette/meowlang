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


/**
 * @fileoverview Minimal static file server for local development of the
 * web-based interpreter. Uses only Node.js built-in modules.
 *
 * Usage:
 *   node scripts/serve.js
 *   PORT=3000 node scripts/serve.js
 */

import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8080;
const MAX_PORT_ATTEMPTS = 10;

/** @type {Record<string, string>} */
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const DEFAULT_MIME_TYPE = 'text/plain; charset=utf-8';

/**
 * Maps a request URL to a file path inside the root directory.
 * @param {string} root Absolute path of the directory being served.
 * @param {string} url The raw request URL.
 * @return {string|null} The absolute file path, or null if the URL is
 *     malformed, escapes the root, or refers to a hidden file.
 */
export function resolvePath(root, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (!pathname.startsWith('/') || pathname.includes('\0')) return null;
  // Rejecting every dot-prefixed segment covers both '..' and hidden files
  // such as .git and .env.
  if (pathname.split(/[/\\]/).some((s) => s.startsWith('.'))) return null;
  if (pathname.endsWith('/')) pathname += 'index.html';
  return path.join(root, pathname);
}

/**
 * Creates a static file server.
 * @param {string} root Absolute path of the directory to serve.
 * @return {http.Server} The server, not yet listening.
 */
export function createServer(root) {
  return http.createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {'Allow': 'GET, HEAD'}).end();
      return;
    }
    const file = resolvePath(root, req.url ?? '/');
    try {
      if (!file) throw new Error('Invalid path');
      const body = await fs.readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] ??
            DEFAULT_MIME_TYPE,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      }).end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, {'Content-Type': DEFAULT_MIME_TYPE})
          .end('Not found\n');
    }
  });
}

/** Starts the server, trying the next port if the default one is taken. */
function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const firstPort = Number(process.env.PORT) || DEFAULT_PORT;
  let port = firstPort;
  const server = createServer(root);
  server.on('error', (/** @type {NodeJS.ErrnoException} */ e) => {
    const canRetry = !process.env.PORT &&
        port < firstPort + MAX_PORT_ATTEMPTS - 1;
    if (e.code === 'EADDRINUSE' && canRetry) {
      server.listen(++port, HOST);
      return;
    }
    console.error(`Cannot start the server: ${e.message}`);
    process.exitCode = 1;
  });
  server.on('listening', () => {
    console.log(`Serving Meowlang at http://${HOST}:${port}/`);
    console.log('Press Ctrl+C to stop.');
  });
  server.listen(port, HOST);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
