import { access, cp, mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createLibrary } from './library.ts';

export async function exportLibrary({ featuresDir, reportDir, outputDir }: {
  featuresDir: string;
  reportDir: string;
  outputDir: string;
}): Promise<string> {
  await access(path.join(reportDir, 'index.html'));
  const { manifest, media, warnings } = await createLibrary({ featuresDir, reportDir });
  await mkdir(path.join(outputDir, 'media'), { recursive: true });
  await Promise.all([...media].map(([destination, source]) => cp(source, path.join(outputDir, destination))));
  await writeFile(path.join(outputDir, 'library.json'), JSON.stringify(manifest));
  for (const file of await readdir(path.join(outputDir, 'media'))) {
    if (/^[a-f0-9]{16}\.(webm|mp4)$/.test(file) && !media.has(`media/${file}`)) {
      await unlink(path.join(outputDir, 'media', file));
    }
  }
  for (const warning of warnings) console.warn(warning);
  const scenarios = manifest.features.flatMap((feature) => feature.scenarios);
  console.log(`Feature library data: ${manifest.features.length} features, ${scenarios.length} scenarios, ${media.size} videos.\nExported ${outputDir}`);
  return outputDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    features: { type: 'string' },
    report: { type: 'string' },
    output: { type: 'string' },
  } });
  if (!values.features || !values.report || !values.output) {
    throw new Error('Usage: export.ts --features <features-directory> --report <html-report-directory> --output <output-directory>');
  }
  await exportLibrary({
    featuresDir: path.resolve(values.features),
    reportDir: path.resolve(values.report),
    outputDir: path.resolve(values.output),
  });
}