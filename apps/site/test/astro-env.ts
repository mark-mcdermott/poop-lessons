// What `astro:env/server` is to the unit tests, which run outside Astro: a
// database in memory, and no key for anything, so nothing leaves the machine.
export const DATABASE_URL = 'pglite:memory';
export const PUBLIC_SITE_URL: string | undefined = undefined;
export const BETTER_AUTH_SECRET: string | undefined = undefined;
export const RESEND_API_KEY: string | undefined = undefined;
export const EMAIL_FROM: string | undefined = undefined;
export const EMAIL_OUTBOX: string | undefined = undefined;
export const AUTH_RATE_LIMIT: string | undefined = undefined;
export const ANTHROPIC_API_KEY: string | undefined = undefined;
export const ANTHROPIC_API_URL: string | undefined = undefined;
export const OPENAI_API_KEY: string | undefined = undefined;
export const OPENAI_API_URL: string | undefined = undefined;
export const LESSON_MODEL: string | undefined = undefined;
export const TEXTBOOK_MODEL: string | undefined = undefined;
export const GRADER_MODEL: string | undefined = undefined;
export const TUTOR_MODEL: string | undefined = undefined;
export const STRIPE_SECRET_KEY: string | undefined = undefined;
export const STRIPE_WEBHOOK_SECRET: string | undefined = undefined;
export const STRIPE_PRICE_ID: string | undefined = undefined;
export const STRIPE_API_URL: string | undefined = undefined;
export const PRINTFUL_API_KEY: string | undefined = undefined;
export const PRINTFUL_STORE_ID: string | undefined = undefined;
export const PRINTFUL_WEBHOOK_SECRET: string | undefined = undefined;
export const PRINTFUL_API_URL: string | undefined = undefined;
export const SHOP_CATALOG: string | undefined = undefined;
export const APP_ORIGINS: string | undefined = undefined;
export const ADMIN_EMAILS: string | undefined = 'boss@example.com, chief@example.com';
