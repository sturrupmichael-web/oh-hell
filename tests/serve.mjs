// Serves the repository at /oh-hell/ and nothing at the site root, the way it runs on
// michaelsturrup.com, so a path that only works from the root fails here too.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

export async function serve(port = 0) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    requests.push(path);
    try {
      if (!path.startsWith('/oh-hell/')) throw new Error('outside the folder');
      const file = path.slice('/oh-hell/'.length) || 'index.html';
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(port, r));
  return { url: `http://localhost:${server.address().port}/oh-hell/`, requests, close: () => new Promise((r) => (server.close(r), server.closeAllConnections())) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`Open ${(await serve(8000)).url}`);
