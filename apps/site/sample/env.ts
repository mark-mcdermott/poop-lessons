// What `astro:env/server` is to the sampler, which runs outside Astro: the model settings from apps/site/.env,
// the same ones the site reads on a developer's machine. Nothing else of the site is needed to write a lesson.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const set = (name: string): string | undefined => process.env[name] || undefined;

export const ANTHROPIC_API_KEY = set('ANTHROPIC_API_KEY');
export const ANTHROPIC_API_URL = set('ANTHROPIC_API_URL');
export const OPENAI_API_KEY = set('OPENAI_API_KEY');
export const OPENAI_API_URL = set('OPENAI_API_URL');
export const LESSON_MODEL = set('LESSON_MODEL');
export const PRO_MODEL = set('PRO_MODEL');
export const TEXTBOOK_MODEL = set('TEXTBOOK_MODEL');
export const GRADER_MODEL = set('GRADER_MODEL');
export const TUTOR_MODEL = set('TUTOR_MODEL');
