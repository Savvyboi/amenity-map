import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const sections = ['# Third-party software notices\n\nGenerated from installed locked dependencies, including build tooling. Data attribution is separate in each release manifest.\n'];
for (const [path, metadata] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
  if (!path || !path.startsWith('node_modules/')) continue;
  let files;
  try { files = await readdir(path); } catch { continue; }
  const pkg = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'));
  sections.push(`## ${pkg.name} ${pkg.version}\n\nDeclared licence: ${metadata.license ?? pkg.license ?? 'see upstream'}\n`);
  const notices = files.filter(file => /^(licen[cs]e|copying|notice)(\.|$|-)/i.test(file));
  for (const notice of notices) {
    try { sections.push(`### ${notice}\n\n\`\`\`text\n${(await readFile(join(path, notice), 'utf8')).trim()}\n\`\`\`\n`); }
    catch { /* Some packages use a directory for notices; declared licence remains above. */ }
  }
}
await writeFile('THIRD_PARTY_NOTICES.md', sections.join('\n'));
console.log('Generated dependency notices from package-lock.json');
