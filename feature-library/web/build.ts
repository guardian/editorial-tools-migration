import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';

const directory = path.dirname(fileURLToPath(import.meta.url));
/** Fixed export location shared with the preview server and isolated browser tests. */
export const outputDir = path.resolve(directory, '../public/library');

export async function buildLibrary(destination = outputDir): Promise<string> {
  await mkdir(destination, { recursive: true });
  await build({
    entryPoints: [path.join(directory, 'app.tsx')],
    outfile: path.join(destination, 'app.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    tsconfig: path.join(directory, 'tsconfig.json'),
  });
  await Promise.all(['index.html', 'styles.css'].map((file) => cp(path.join(directory, file), path.join(destination, file))));
  await cp(path.join(directory, 'assets/grid-logo.svg'), path.join(destination, 'grid-logo.svg'));
  await cp(path.join(directory, 'assets/fonts'), path.join(destination, 'fonts'), { recursive: true });
  console.log(`Built feature library UI: ${destination}`);
  return destination;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { output: { type: 'string' } } });
  await buildLibrary(values.output ? path.resolve(values.output) : undefined);
}