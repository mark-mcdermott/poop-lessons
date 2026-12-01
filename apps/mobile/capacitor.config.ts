import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pooplessons.app',
  appName: 'Poop Lessons',
  // Made by `pnpm build`: the site's pages in their clean edition. Not committed.
  webDir: 'www',
  // The tile, so nothing flashes white before the first page draws.
  backgroundColor: '#bfe5d7',
};

export default config;
