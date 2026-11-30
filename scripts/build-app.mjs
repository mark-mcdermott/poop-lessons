#!/usr/bin/env node
// Builds the pages the phone apps carry, into apps/mobile/www: the site's
// pages in the clean edition, told to find their server at the website.
//
//   pnpm --filter @pooplessons/mobile build
//
// APP_SERVER names another server, for trying the app against one on a
// laptop: APP_SERVER=http://localhost:4321
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'apps/site');
const built = join(site, 'dist-app');
const www = join(root, 'apps/mobile/www');
const server = process.env.APP_SERVER ?? 'https://pooplessons.com';

rmSync(built, { recursive: true, force: true });
execFileSync('pnpm', ['exec', 'astro', 'build', '--outDir', 'dist-app'], {
  cwd: site,
  stdio: 'inherit',
  env: { ...process.env, PUBLIC_EDITION: 'clean', PUBLIC_API_ORIGIN: server, ASTRO_TELEMETRY_DISABLED: '1' },
});

// Only what a browser is sent. The server stays on the website.
rmSync(www, { recursive: true, force: true });
cpSync(join(built, 'client'), www, { recursive: true });
// The shop's pictures and its page have no place in the app.
rmSync(join(www, 'shop'), { recursive: true, force: true });
rmSync(built, { recursive: true, force: true });
console.log(`build-app: apps/mobile/www is ready, for the server at ${server}`);
