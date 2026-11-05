import { createServer } from 'vite';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const out = path.resolve('motion-out/background-playback');
await mkdir(out, { recursive: true });
const server = await createServer({ server: { host:'127.0.0.1', port:5189, strictPort:true }, plugins:[{
  name:'playback-check-trace', configureServer(vite) {
    vite.middlewares.use('/__playback-check/log', (req,res) => {
      if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }
      let body=''; req.on('data',chunk=>{ body+=chunk; if(body.length>20000)req.destroy(); });
      req.on('end',()=>{
        try {
          const data=JSON.parse(body);
          const run=String(data.run).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80);
          void appendFile(path.join(out,`${run}.jsonl`),JSON.stringify({...data,received:Date.now()})+'\n').then(()=>{res.writeHead(204);res.end();});
        } catch {res.writeHead(400);res.end();}
      });
    });
  },
}] });
await server.listen(); server.printUrls();
