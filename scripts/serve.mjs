import http from 'node:http';
import { readFile } from 'node:fs/promises';
const html = await readFile(new URL('../dist/index.html', import.meta.url));
const port = Number(process.env.PORT ?? 4173);
http
  .createServer((req, res) => {
    if (!['/', '/index.html'].includes(new URL(req.url, 'http://localhost').pathname)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : html);
  })
  .listen(port, '127.0.0.1', () => console.log('Signal Studio: http://127.0.0.1:' + port));
