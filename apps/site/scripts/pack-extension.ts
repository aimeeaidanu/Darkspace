import { zipSync, type Zippable } from 'fflate';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Zips the built extension into the site, inside a folder so it unpacks to one thing to select. */
const source = fileURLToPath(new URL('../../extension/dist', import.meta.url));
const target = fileURLToPath(new URL('../dist/darkspace-extension.zip', import.meta.url));

const files: Zippable = {};
for (const name of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
  const path = join(source, name);
  if (statSync(path).isFile()) files[`darkspace/${relative(source, path).split(sep).join('/')}`] = readFileSync(path);
}
if (!files['darkspace/manifest.json']) throw new Error('The extension has not been built.');

writeFileSync(target, zipSync(files, { level: 9 }));
console.log(`Packed ${Object.keys(files).length} files into darkspace-extension.zip`);
