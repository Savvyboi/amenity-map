import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function prepareDirectory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await prepareDirectory(path);
      continue;
    }
    if (!entry.name.endsWith('.d.ts')) continue;
    const content = (await readFile(path, 'utf8'))
      .replace(/^import ['"][^'"]+\.css['"];\r?\n/gm, '')
      .replace(/(['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2');
    await writeFile(path, content);
  }
}

await prepareDirectory('dist/widget');
