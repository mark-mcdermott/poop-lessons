#!/usr/bin/env node
// Builds the clean edition, the one for the app stores, and fails if a curse
// is anywhere in what it would ship. Run by CI, so a curse added to a page
// without going through apps/site/src/brand.ts is caught before a store
// reviewer finds it.
//
//   pnpm check:clean
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'apps/site');
const out = join(site, 'dist-clean');

/** Whole words only, so "Scunthorpe" and "class" pass. Add to it as the site finds new ways to swear. */
const CURSES = /\b(shit\w*|fuck\w*|bullshit|asshole\w*|bitch\w*|damn\w*|crap\w*)\b/gi;
const TEXT = /\.(html|js|mjs|css|json|txt|xml|svg|webmanifest)$/;

function* files(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (TEXT.test(entry.name)) yield path;
  }
}

rmSync(out, { recursive: true, force: true });
execFileSync('pnpm', ['exec', 'astro', 'build', '--outDir', 'dist-clean'], {
  cwd: site,
  stdio: 'inherit',
  env: { ...process.env, PUBLIC_EDITION: 'clean', ASTRO_TELEMETRY_DISABLED: '1' },
});

const found = [];
// Only what is sent to a browser. The server's own code never reaches a reader.
for (const path of files(join(out, 'client'))) {
  const hits = readFileSync(path, 'utf8').match(CURSES);
  if (hits) found.push(`${relative(out, path)}: ${[...new Set(hits.map((hit) => hit.toLowerCase()))].join(', ')}`);
}
rmSync(out, { recursive: true, force: true });

if (found.length > 0) {
  console.error(`check:clean: the clean edition swears in ${found.length} file(s):\n  ${found.join('\n  ')}`);
  console.error('Words that differ between the editions belong in apps/site/src/brand.ts.');
  process.exit(1);
}
console.log('check:clean: the clean edition is clean.');
