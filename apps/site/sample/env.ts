// What `astro:env/server` is to the sampler, which runs outside Astro: the model settings from apps/site/.env,
// the same ones the site reads on a developer's machine. Nothing else of the site is needed to write a lesson.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const set = (name: string): string | undefined => process.env[name] || undefined;

// A developer's .env often points the site at the pretend model, so the site can be tried with no key and nothing
// spent. A sample is only worth reading from the real thing, so that setting is not followed here: the sampler
// calls Anthropic itself unless SAMPLE_API_URL says otherwise. And it takes SAMPLE_ANTHROPIC_API_KEY first, so a
// real key can sit in .env for this alone while the site on the same machine goes on using the pretend one.
export const ANTHROPIC_API_KEY = set('SAMPLE_ANTHROPIC_API_KEY') ?? set('ANTHROPIC_API_KEY');
export const ANTHROPIC_API_URL = set('SAMPLE_API_URL');
// A sample's pictures are looked up on Wikipedia itself, as a real lesson's are.
export const WIKIPEDIA_API_URL = undefined;
export const OPENAI_API_KEY = set('OPENAI_API_KEY');
export const OPENAI_API_URL = set('OPENAI_API_URL');
export const LESSON_MODEL = set('LESSON_MODEL');
export const PRO_MODEL = set('PRO_MODEL');
export const TEXTBOOK_MODEL = set('TEXTBOOK_MODEL');
export const GRADER_MODEL = set('GRADER_MODEL');
export const TUTOR_MODEL = set('TUTOR_MODEL');
