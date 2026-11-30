/** Builds a self-contained static site from the React viewer, Gherkin and an HTML report. */
import { cp, mkdir, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { createLibrary } from './library.ts';

const directory = path.dirname(fileURLToPath(import.meta.url));
/** Fixed export location shared with the preview server and isolated browser tests. */
export const outputDir = path.resolve(directory, '../public/library');
export const defaultE2eDir = path.resolve(directory, '../temp/grid/e2e-tests');

export interface BuildOptions {
  e2eDir?: string;
  reportDir?: string;
}

/**
 * @param options - E2e source directory and optional Playwright HTML report directory.
 * @returns The absolute output directory after writing the bundle, assets, manifest and videos.
 * Reuses Grid's logo/fonts, logs missing-media warnings and removes previously generated
 * videos no longer referenced by the snapshot. Source features and report files are untouched.
 * @throws If importing, bundling, copying or writing any required output fails.
 */
export async function buildLibrary({ e2eDir = defaultE2eDir, reportDir = path.join(e2eDir, 'playwright-report') }: BuildOptions = {}): Promise<string> {
  const { manifest, media, warnings } = await createLibrary({
    featuresDir: path.join(e2eDir, 'features'), reportDir,
  });
  await mkdir(path.join(outputDir, 'media'), { recursive: true });
  await build({
    entryPoints: [path.join(directory, 'app.tsx')],
    outfile: path.join(outputDir, 'app.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    tsconfig: path.join(directory, 'tsconfig.json'),
  });
  await Promise.all(['index.html', 'styles.css'].map((file) => cp(path.join(directory, file), path.join(outputDir, file))));
  await cp(path.join(directory, 'assets/grid-logo.svg'), path.join(outputDir, 'grid-logo.svg'));
  await cp(path.join(directory, 'assets/fonts'), path.join(outputDir, 'fonts'), { recursive: true });
  await rm(path.join(outputDir, 'icons.js'), { force: true });
  await Promise.all([...media].map(([destination, source]) => cp(source, path.join(outputDir, destination))));
  await writeFile(path.join(outputDir, 'library.json'), JSON.stringify(manifest));
  // Only prune filenames produced by this exporter, leaving other files in media/ alone.
  for (const file of await readdir(path.join(outputDir, 'media'))) {
    if (/^[a-f0-9]{16}\.(webm|mp4)$/.test(file) && !media.has(`media/${file}`)) {
      await unlink(path.join(outputDir, 'media', file));
    }
  }
  for (const warning of warnings) console.warn(warning);
  const scenarios = manifest.features.flatMap((feature) => feature.scenarios);
  console.log(`Feature library: ${manifest.features.length} features, ${scenarios.length} scenarios, ${media.size} videos.\nBuilt ${outputDir}`);
  return outputDir;
}

// Importing buildLibrary does not trigger a build; only direct CLI execution parses --report.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { e2e: { type: 'string' }, report: { type: 'string' } } });
  await buildLibrary({
    e2eDir: values.e2e ? path.resolve(values.e2e) : undefined,
    reportDir: values.report ? path.resolve(values.report) : undefined,
  });
}