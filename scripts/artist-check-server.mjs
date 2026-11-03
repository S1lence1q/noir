/** Dedicated Vite fixture server with actual delayed/failed image responses. */
import { createServer } from 'vite';
const server = await createServer({
  server: { host: '127.0.0.1', port: 5188, strictPort: true },
  plugins: [{
    name: 'artist-check-images',
    configureServer(vite) {
      vite.middlewares.use('/__artist-check/portrait.svg', (req, res) => {
        const params = new URL(req.url, 'http://localhost').searchParams;
        setTimeout(() => {
          if (params.has('fail')) { res.writeHead(404); res.end(); return; }
          const color = params.get('color') === 'rose' ? '#e07a9a' : '#1f3fbf';
          res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
          res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><rect width="320" height="320" fill="${color}"/><circle cx="160" cy="115" r="50" fill="#ede8de"/><path d="M55 320v-30a105 105 0 0 1 210 0v30" fill="#ede8de"/></svg>`);
        }, Math.min(3000, Math.max(0, Number(params.get('delay')) || 0)));
      });
    },
  }],
});
await server.listen();
server.printUrls();
