// Writes one topic as a whole course in every way the site can write it: each level of the reader crossed with
// each depth of the writing, nine courses in all. It is for reading the lessons side by side and for knowing what
// they cost, so every call to a model is counted: what went in, what came out, how long it took.
//
//   TOPIC="How black holes work" pnpm sample:course
//
// It uses the site's own writer and prompts and touches no database. The key is SAMPLE_ANTHROPIC_API_KEY in
// apps/site/.env, or ANTHROPIC_API_KEY if there is no such line, and it always asks Anthropic itself. What
// it cannot copy is a reader: on the site a later lesson is told how the last answers went, and here nobody has
// answered anything, so every lesson is written as for somebody keeping pace. What comes out goes in samples/.

import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEPTHS, DEPTH_LABEL, DIFFICULTIES, DIFFICULTY_LABEL, STARTER_TOPICS, WILDCARD_TOPICS, type Depth, type Difficulty, type GeneratedLesson, type GeneratedOutline, type Tier } from '@pooplessons/lessons';
import { expect, it } from 'vitest';
import { getWriter } from '../src/server/writer';

/**
 * What a million tokens cost, in and out, in dollars, at Anthropic's list price when this was written (December
 * 2026). The token counts in the report are measured. The dollars are those counts times this table, so when a
 * price changes, change it here and the old counts can be priced again by hand.
 */
const PRICE: Record<string, { in: number; out: number }> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-opus-5-5': { in: 4, out: 20 },
};

interface Call {
  course: string;
  what: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  ms: number;
  ok: boolean;
}

const calls: Call[] = [];
/** Which course and piece the call being made is for. Courses are written side by side, so each piece of work carries its own name with it. */
const doing = new AsyncLocalStorage<{ course: string; what: string }>();

// Every call to a model goes through fetch. This one stands in front of it and reads what the provider says it
// used, from a copy of the answer, so the site's own code is run untouched and still everything is counted.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const started = Date.now();
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  // A call that never reached anybody says only "fetch failed". Where it was going and why is what is needed to mend it.
  const response = await realFetch(input, init).catch((error: Error & { cause?: { code?: string; message?: string } }) => {
    throw new Error(`Nothing answered at ${new URL(url).origin} (${error.cause?.code ?? error.cause?.message ?? error.message}).`);
  });
  if (!/\/v1\/(messages|chat\/completions)$/.test(url) || typeof init?.body !== 'string') return response;
  const asked = JSON.parse(init.body) as { model?: string };
  const label = doing.getStore() ?? { course: '?', what: '?' };
  const usage = await response
    .clone()
    .json()
    .then((body: { usage?: Record<string, number> }) => body.usage ?? {})
    .catch(() => ({}) as Record<string, number>);
  calls.push({
    ...label,
    model: asked.model ?? '?',
    tokensIn: (usage.input_tokens ?? usage.prompt_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
    tokensOut: usage.output_tokens ?? usage.completion_tokens ?? 0,
    ms: Date.now() - started,
    ok: response.ok,
  });
  return response;
};

const dollars = (call: Pick<Call, 'model' | 'tokensIn' | 'tokensOut'>): number | null => {
  const price = PRICE[call.model];
  return price ? (call.tokensIn * price.in + call.tokensOut * price.out) / 1_000_000 : null;
};

const money = (amount: number | null): string => (amount === null ? 'no price' : `$${amount.toFixed(amount < 1 ? 3 : 2)}`);
const words = (lesson: GeneratedLesson): number => lesson.segments.reduce((sum, part) => sum + part.body.split(/\s+/).filter(Boolean).length, 0);
const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

interface Written {
  difficulty: Difficulty;
  depth: Depth;
  model: string;
  outline: GeneratedOutline | null;
  lessons: (GeneratedLesson | null)[];
  failures: string[];
}

/** One course, start to finish, the way the site writes it: the plan, then each lesson told what the ones before it taught. */
async function writeCourse(topic: string, tier: Tier, difficulty: Difficulty, depth: Depth): Promise<Written> {
  const made = getWriter(tier, depth);
  if (!made) throw new Error('There is no model key. Put SAMPLE_ANTHROPIC_API_KEY in apps/site/.env.');
  const name = `${difficulty}-${depth}`;
  const course: Written = { difficulty, depth, model: made.model, outline: null, lessons: [], failures: [] };

  const noting = <T>(what: string, job: () => Promise<T>): Promise<T> => doing.run({ course: name, what }, job);

  try {
    course.outline = await noting('plan', () => made.writer.outline({ topic, difficulty, depth }));
  } catch (error) {
    course.failures.push(`The plan: ${error instanceof Error ? error.message : String(error)}`);
    return course;
  }
  const plan = course.outline.lessons.map((entry) => ({ title: entry.title, aim: entry.aim }));
  const taught: string[] = [];
  for (let position = 0; position < plan.length; position += 1) {
    try {
      const lesson = await noting(`lesson ${position + 1}`, () => made.writer.lesson({ course: course.outline!.title, difficulty, outline: plan, position, taught: [...taught], depth }));
      course.lessons.push(lesson);
      taught.push(lesson.takeaway);
    } catch (error) {
      course.lessons.push(null);
      course.failures.push(`Lesson ${position + 1}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return course;
}

// ---- The report ---------------------------------------------------------------

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A lesson's writing, near enough to how the site shows it to be read: paragraphs, bold, terms with their meanings, and a diagram as what was asked for. */
function body(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => {
      if (block.trim().startsWith('```')) return `<pre>${escape(block.trim())}</pre>`;
      const inline = escape(block)
        .replace(/\[([^\]]+)\]\(term &quot;([^)]*?)&quot;\)/g, '<abbr title="$2">$1</abbr>')
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/\n/g, '<br>');
      return `<p>${inline}</p>`;
    })
    .join('\n');
}

function lessonHtml(lesson: GeneratedLesson | null, position: number): string {
  if (!lesson) return `<article><h3>Lesson ${position + 1}</h3><p class="bad">This one did not come back.</p></article>`;
  const parts = lesson.segments
    .map((part) => {
      const questions = part.questions
        .map((question) => {
          const answer = question.options ? `<ol>${question.options.map((option, index) => `<li${index === question.correctIndex ? ' class="right"' : ''}>${escape(option)}</li>`).join('')}</ol>` : `<p class="answer">Wants: ${escape(question.expectedAnswer ?? '')}</p>`;
          return `<div class="q"><p><b>${escape(question.prompt)}</b></p>${answer}${question.explanation ? `<p class="why">${escape(question.explanation)}</p>` : ''}</div>`;
        })
        .join('');
      return `<section><h4>${escape(part.title)} <small>${part.type}</small></h4>${body(part.body)}${questions}</section>`;
    })
    .join('');
  return `<article><h3>Lesson ${position + 1}: ${escape(lesson.title)}</h3><p class="meta">${words(lesson).toLocaleString()} words of reading, said to take ${lesson.estMinutes} min. Leaves you knowing: ${escape(lesson.takeaway)}</p>${parts}</article>`;
}

function report(topic: string, tier: Tier, courses: Written[], tookMs: number): { html: string; text: string; csv: string } {
  const of = (name: string) => calls.filter((call) => call.course === name);
  const sum = (some: Call[]) => ({
    calls: some.length,
    tokensIn: some.reduce((total, call) => total + call.tokensIn, 0),
    tokensOut: some.reduce((total, call) => total + call.tokensOut, 0),
    dollars: some.every((call) => dollars(call) !== null) ? some.reduce((total, call) => total + (dollars(call) ?? 0), 0) : null,
    seconds: some.reduce((total, call) => total + call.ms, 0) / 1000,
  });
  const all = sum(calls);
  const lessonCalls = calls.filter((call) => call.what.startsWith('lesson'));
  const lessonsWritten = courses.reduce((total, course) => total + course.lessons.filter(Boolean).length, 0);

  const lines: string[] = [`"${topic}", written nine ways on the ${tier} plan.`, ''];
  lines.push('course                  model               lessons  calls  tokens in  tokens out      cost  model time');
  for (const course of courses) {
    const name = `${course.difficulty}-${course.depth}`;
    const total = sum(of(name));
    lines.push([name.padEnd(22), course.model.padEnd(19), String(course.lessons.filter(Boolean).length).padStart(7), String(total.calls).padStart(6), total.tokensIn.toLocaleString().padStart(10), total.tokensOut.toLocaleString().padStart(11), money(total.dollars).padStart(9), `${Math.round(total.seconds)}s`.padStart(11)].join(' '));
  }
  lines.push('');
  lines.push('By depth, for one lesson (the plan left out):');
  for (const depth of DEPTHS) {
    const some = lessonCalls.filter((call) => call.course.endsWith(`-${depth}`));
    const written = courses.filter((course) => course.depth === depth).reduce((total, course) => total + course.lessons.filter(Boolean).length, 0);
    if (written === 0) continue;
    const total = sum(some);
    lines.push(`  ${depth.padEnd(7)} ${Math.round(total.tokensIn / written).toLocaleString()} tokens in, ${Math.round(total.tokensOut / written).toLocaleString()} out, ${money(total.dollars === null ? null : total.dollars / written)} and ${Math.round(total.seconds / written)}s of a model's time, over ${written} lessons`);
  }
  const plans = sum(calls.filter((call) => call.what === 'plan'));
  if (plans.calls > 0) lines.push(`  a plan  ${Math.round(plans.tokensIn / plans.calls).toLocaleString()} tokens in, ${Math.round(plans.tokensOut / plans.calls).toLocaleString()} out, ${money(plans.dollars === null ? null : plans.dollars / plans.calls)}`);
  lines.push('');
  lines.push(`In all: ${lessonsWritten} lessons and ${courses.filter((course) => course.outline).length} plans in ${all.calls} calls, ${all.tokensIn.toLocaleString()} tokens in and ${all.tokensOut.toLocaleString()} out, ${money(all.dollars)}. ${Math.round(tookMs / 60000)} minutes by the clock, the nine courses side by side.`);
  lines.push('Tokens are as the provider counted them, thinking included. Dollars are those counts at the list prices in apps/site/sample/course.sample.ts.');
  const extra = all.calls - lessonsWritten - courses.filter((course) => course.outline).length;
  if (extra > 0) lines.push(`${extra} of the calls were second tries, or tries that failed. They are in the cost.`);
  const failures = courses.flatMap((course) => course.failures.map((failure) => `  ${course.difficulty}-${course.depth}: ${failure}`));
  if (failures.length > 0) lines.push('', 'What did not come back:', ...failures);
  const text = lines.join('\n');

  const csv = ['course,what,model,tokens_in,tokens_out,dollars,ms,ok', ...calls.map((call) => [call.course, call.what, call.model, call.tokensIn, call.tokensOut, dollars(call)?.toFixed(5) ?? '', call.ms, call.ok].join(','))].join('\n');

  const picker = `<table class="pick"><tr><th></th>${DEPTHS.map((depth) => `<th>${DEPTH_LABEL[depth]}</th>`).join('')}</tr>${DIFFICULTIES.map(
    (difficulty) =>
      `<tr><th>${escape(DIFFICULTY_LABEL[difficulty])}</th>${DEPTHS.map((depth) => {
        const course = courses.find((one) => one.difficulty === difficulty && one.depth === depth);
        const total = sum(of(`${difficulty}-${depth}`));
        return `<td><a href="#${difficulty}-${depth}">${course?.lessons.filter(Boolean).length ?? 0} lessons</a><br><small>${money(total.dollars)}</small></td>`;
      }).join('')}</tr>`,
  ).join('')}</table>`;
  const sections = courses
    .map((course) => {
      const name = `${course.difficulty}-${course.depth}`;
      if (!course.outline) return `<section class="course" id="${name}"><h2>${name}</h2><p class="bad">${escape(course.failures.join(' '))}</p></section>`;
      return `<section class="course" id="${name}"><h2>${escape(course.outline.title)} <small>${escape(DIFFICULTY_LABEL[course.difficulty])} · ${DEPTH_LABEL[course.depth]} · ${course.model}</small></h2><p>${escape(course.outline.blurb)}</p>${course.outline.scope ? `<p class="meta">Scope: ${escape(course.outline.scope)}</p>` : ''}<ol class="plan">${course.outline.lessons.map((entry) => `<li><b>${escape(entry.title)}</b> ${escape(entry.aim)}</li>`).join('')}</ol>${course.lessons.map(lessonHtml).join('')}<p><a href="#top">Back to the top</a></p></section>`;
    })
    .join('\n');
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(topic)}, nine ways</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#33241a;background:#fdf6ea}h2{margin-top:3rem;border-top:3px solid #33241a;padding-top:1rem}h2 small,h4 small{font-weight:400;font-size:.8rem;color:#7a6a5c}article{background:#fff;border:2px solid #33241a;border-radius:14px;padding:.5rem 1.25rem;margin:1.25rem 0}.meta,.why{color:#6b5a4c;font-size:.9rem}.q{border-left:4px solid #f7c44f;padding-left:.8rem;margin:1rem 0}.right{font-weight:700}.bad{color:#b3261e}pre{white-space:pre-wrap;background:#f3eadb;padding:.6rem;border-radius:8px;font-size:.8rem}table.pick{border-collapse:collapse}.pick td,.pick th{border:1px solid #c9b9a6;padding:.5rem .8rem;text-align:center}abbr{text-decoration:underline dotted}</style>
<h1 id="top">${escape(topic)}, nine ways</h1><p class="meta">Written on the ${tier} plan. Diagrams show as what the model asked for, not drawn. Nobody answered any questions, so no lesson was told how the last one went.</p>${picker}<pre>${escape(text)}</pre>${sections}`;
  return { html, text, csv };
}

it('writes a topic as a course in every level and depth, and counts what it cost', async () => {
  const pool = [...STARTER_TOPICS, ...WILDCARD_TOPICS];
  const topic = process.env.TOPIC?.trim() || pool[Math.floor(Math.random() * pool.length)]!;
  const tier: Tier = process.env.TIER === 'pro' ? 'pro' : 'free';
  expect(getWriter(tier), 'There is no model key. Put SAMPLE_ANTHROPIC_API_KEY in apps/site/.env.').not.toBeNull();
  console.log(`Writing "${topic}" nine ways on the ${tier} plan, asking ${process.env.SAMPLE_API_URL || 'Anthropic'}. This takes a while.`);

  const started = Date.now();
  const pairs = DIFFICULTIES.flatMap((difficulty) => DEPTHS.map((depth) => ({ difficulty, depth })));
  const courses = await Promise.all(pairs.map(({ difficulty, depth }) => writeCourse(topic, tier, difficulty, depth)));

  const folder = join(fileURLToPath(new URL('../../../samples', import.meta.url)), `${slug(topic)}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
  mkdirSync(folder, { recursive: true });
  const { html, text, csv } = report(topic, tier, courses, Date.now() - started);
  writeFileSync(join(folder, 'index.html'), html);
  writeFileSync(join(folder, 'costs.txt'), `${text}\n`);
  writeFileSync(join(folder, 'calls.csv'), `${csv}\n`);
  writeFileSync(join(folder, 'courses.json'), JSON.stringify({ topic, tier, courses }, null, 2));
  console.log(`\n${text}\n\nTo read them, open ${join(folder, 'index.html')}`);
  expect(courses.some((course) => course.outline)).toBe(true);
});
