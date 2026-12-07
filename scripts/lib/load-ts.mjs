// Bundle a TypeScript module from src/ with esbuild (ships with Vite) and import it, so node tests
// can exercise app code that uses extensionless imports. Browser-only modules must not be loaded.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadTs(entry) {
  const out = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
    define: { 'import.meta.env.DEV': 'false' },
  });
  const dir = mkdtempSync(join(tmpdir(), 'noir-ts-'));
  const file = join(dir, 'module.mjs');
  writeFileSync(file, out.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}
