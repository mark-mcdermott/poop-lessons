import {
  ANTHROPIC_API_KEY,
  ANTHROPIC_API_URL,
  GRADER_MODEL,
  LESSON_MODEL,
  OPENAI_API_KEY,
  PRO_MODEL,
  OPENAI_API_URL,
  TEXTBOOK_MODEL,
  TUTOR_MODEL,
} from 'astro:env/server';

// The two model providers, called with plain `fetch` and no SDK. Each call
// gives back the model's text; whoever calls owns the prompt and the parsing.
// From Fullstack Wolfpack's `server/llm.ts`. What is gone is the learner's own
// key: here the site's key writes everything.

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface Completion {
  system: string;
  messages: LlmMessage[];
  maxTokens?: number;
  /** Holds the reply to this JSON Schema where the provider can, and asks for JSON where it cannot. */
  jsonSchema?: object;
  /** Asks for a JSON object of no fixed shape. */
  json?: boolean;
  /** How hard the model should think before it answers, where the provider has such a setting. Left to the provider when not given. */
  effort?: 'low' | 'medium' | 'high';
}

/**
 * Room for a model to think in, on top of the room for its answer. Anthropic's
 * newer models think before they write unless told not to, and count that
 * thinking against the same limit as the answer: with no room for it, a long
 * answer is cut off before its end. This is a ceiling, not a cost: only what
 * is written is paid for.
 */
const THINKING_ROOM = 16_000;

/**
 * The jobs a model does here. Each can be given a model of its own, but for
 * the second look, which has the stronger default and no setting, and for
 * suggesting topics, which has the cheap one and no setting.
 */
export type Job = 'lesson' | 'pro' | 'textbook' | 'grader' | 'tutor' | 'appeal' | 'suggest';

export interface Model {
  provider: 'anthropic' | 'openai';
  /** The model's name, as the provider knows it. */
  name: string;
  complete(request: Completion): Promise<string>;
}

// The defaults, by job: something strong writes the lessons, something quick
// and cheap marks answers, and the tutor sits between. A Pro account's
// lessons have a model of their own, so that the everyday one can be set to
// something cheaper and Pro's left strong. The strongest writes a Pro
// account's lessons that are chapters of a textbook: there are fewer of
// them, each is long, and thin writing shows. LESSON_MODEL, PRO_MODEL,
// TEXTBOOK_MODEL, GRADER_MODEL and TUTOR_MODEL name another.
const ANTHROPIC_DEFAULT: Record<Job, string> = {
  lesson: 'claude-sonnet-5-5',
  pro: 'claude-sonnet-5-5',
  textbook: 'claude-opus-5-5',
  grader: 'claude-haiku-5-5',
  tutor: 'claude-sonnet-5-5',
  // A second opinion is worth having only from a stronger marker than the first.
  appeal: 'claude-sonnet-5-5',
  // Naming a few topics is light work, and is done for everybody: the quick and cheap one.
  suggest: 'claude-haiku-5-5',
};
const OPENAI_DEFAULT: Record<Job, string> = { lesson: 'gpt-4o', pro: 'gpt-4o', textbook: 'gpt-4o', grader: 'gpt-4o-mini', tutor: 'gpt-4o-mini', appeal: 'gpt-4o', suggest: 'gpt-4o-mini' };

function named(job: Job): string | undefined {
  return { lesson: LESSON_MODEL, pro: PRO_MODEL, textbook: TEXTBOOK_MODEL, grader: GRADER_MODEL, tutor: TUTOR_MODEL, appeal: undefined, suggest: undefined }[job] || undefined;
}

async function refusedBy(provider: string, response: Response): Promise<Error> {
  const detail = (await response.text().catch(() => '')).slice(0, 300);
  return new Error(`${provider} answered ${response.status}. ${detail}`);
}

/** ANTHROPIC_API_URL points somewhere other than Anthropic: the fake model, for tests and for trying the site with no key. */
async function anthropicComplete(apiKey: string, model: string, request: Completion): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    max_tokens: (request.maxTokens ?? 1024) + THINKING_ROOM,
    system: request.system,
    messages: request.messages,
  };
  const config: Record<string, unknown> = {};
  if (request.jsonSchema) config.format = { type: 'json_schema', schema: request.jsonSchema };
  if (request.effort) config.effort = request.effort;
  if (Object.keys(config).length > 0) body.output_config = config;
  const response = await fetch(`${ANTHROPIC_API_URL || 'https://api.anthropic.com'}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await refusedBy('Anthropic', response);
  const data = (await response.json()) as { stop_reason?: string; content?: { type: string; text?: string }[] };
  if (data.stop_reason === 'refusal') throw new Error('Anthropic declined the request.');
  if (data.stop_reason === 'max_tokens') throw new Error('The reply was cut off before it finished.');
  const text = data.content?.find((block) => block.type === 'text')?.text;
  if (typeof text !== 'string') throw new Error('Anthropic sent a reply with no text in it.');
  return text;
}

async function openAiComplete(apiKey: string, model: string, request: Completion): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    max_completion_tokens: request.maxTokens ?? 1024,
    messages: [{ role: 'system', content: request.system }, ...request.messages],
  };
  if (request.jsonSchema || request.json) body.response_format = { type: 'json_object' };
  const response = await fetch(`${OPENAI_API_URL || 'https://api.openai.com'}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await refusedBy('OpenAI', response);
  const data = (await response.json()) as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length') throw new Error('The reply was cut off before it finished.');
  const content = choice?.message?.content;
  if (typeof content !== 'string') throw new Error('OpenAI sent a reply with no text in it.');
  return content;
}

/**
 * The model for a job, or null while the site has no key. Claude when there
 * is a key for it, OpenAI otherwise.
 */
export function modelFor(job: Job): Model | null {
  if (ANTHROPIC_API_KEY) {
    const key = ANTHROPIC_API_KEY;
    const name = named(job) ?? ANTHROPIC_DEFAULT[job];
    return { provider: 'anthropic', name, complete: (request) => anthropicComplete(key, name, request) };
  }
  if (OPENAI_API_KEY) {
    const key = OPENAI_API_KEY;
    const name = named(job) ?? OPENAI_DEFAULT[job];
    return { provider: 'openai', name, complete: (request) => openAiComplete(key, name, request) };
  }
  return null;
}
