import node from '@astrojs/node';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, envField } from 'astro/config';

const onVercel = Boolean(process.env.VERCEL);

// Read when a request needs it, never at build time, so a build succeeds
// with none of them set and a missing one is named by whatever asks for it.
const atRunTime = () => envField.string({ context: 'server', access: 'secret', optional: true });

// Every page is prerendered; only the routes under /api run on a server.
// Vercel gets its own adapter. Anywhere else the build is the static pages
// (dist/client) beside a small Node server (dist/server).
export default defineConfig({
  site: 'https://pooplessons.com',
  output: 'static',
  adapter: onVercel ? vercel({ maxDuration: 300 }) : node({ mode: 'standalone' }),
  integrations: [react()],
  // A link's page is fetched as it is pressed, so it is there by the time the press ends.
  prefetch: { prefetchAll: true, defaultStrategy: 'tap' },
  devToolbar: { enabled: false },
  env: {
    schema: {
      PUBLIC_SITE_URL: atRunTime(),
      DATABASE_URL: atRunTime(),
      BETTER_AUTH_SECRET: atRunTime(),
      RESEND_API_KEY: atRunTime(),
      EMAIL_FROM: atRunTime(),
      EMAIL_OUTBOX: atRunTime(),
      AUTH_RATE_LIMIT: atRunTime(),
      APP_ORIGINS: atRunTime(),
      ADMIN_EMAILS: atRunTime(),
      TURNSTILE_SITE_KEY: atRunTime(),
      TURNSTILE_SECRET_KEY: atRunTime(),
      CRON_SECRET: atRunTime(),
      SUPPORT_EMAIL: atRunTime(),
      ANTHROPIC_API_KEY: atRunTime(),
      ANTHROPIC_API_URL: atRunTime(),
      WIKIPEDIA_API_URL: atRunTime(),
      OPENAI_API_KEY: atRunTime(),
      OPENAI_API_URL: atRunTime(),
      LESSON_MODEL: atRunTime(),
      PRO_MODEL: atRunTime(),
      TEXTBOOK_MODEL: atRunTime(),
      GRADER_MODEL: atRunTime(),
      TUTOR_MODEL: atRunTime(),
      STRIPE_SECRET_KEY: atRunTime(),
      STRIPE_WEBHOOK_SECRET: atRunTime(),
      STRIPE_PRICE_ID: atRunTime(),
      STRIPE_API_URL: atRunTime(),
      PRINTFUL_API_KEY: atRunTime(),
      PRINTFUL_STORE_ID: atRunTime(),
      PRINTFUL_WEBHOOK_SECRET: atRunTime(),
      PRINTFUL_API_URL: atRunTime(),
      SHOP_CATALOG: atRunTime(),
    },
  },
  vite: {
    plugins: [tailwindcss()],
    // The in-process database is for tests and offline work. A Vercel build
    // drops it, driver and all.
    define: { __LOCAL_DATABASE__: JSON.stringify(!onVercel) },
  },
});
