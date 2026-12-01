// A stand-in for the model, for trying the site with no key and no bill.
// It speaks enough of Anthropic's Messages API for the site to use it:
//
//   pnpm fake:llm
//
// and in apps/site/.env:
//
//   ANTHROPIC_API_KEY=fake
//   ANTHROPIC_API_URL=http://localhost:4010
//
// What it writes is filler in the right shape. It teaches nothing; it is for
// seeing the pages work.
import { createServer } from 'node:http';

const PORT = Number(process.env.FAKE_LLM_PORT ?? 4010);
/** How long it pretends to think, so the waiting states can be seen. */
const DELAY_MS = Number(process.env.FAKE_LLM_DELAY_MS ?? 1500);

function outline(prompt) {
  const topic = (prompt.match(/<topic>([\s\S]*?)<\/topic>/)?.[1] ?? 'something').trim();
  if (/refuse me/i.test(topic)) return { refused: 'That is not something pooplessons can make a course of.' };
  const title = topic.charAt(0).toUpperCase() + topic.slice(1);
  const lessons = ['The one idea underneath it', 'How it actually works', 'Where intuition goes wrong', 'A case worked through', 'Using it yourself'];
  return {
    title,
    blurb: `A short course on ${topic}, one idea at a sitting.`,
    lessons: lessons.map((name) => ({ title: name, aim: `Explain "${name.toLowerCase()}" for ${topic} in your own words.` })),
  };
}

function lesson(prompt) {
  const course = prompt.match(/short course called "([^"]*)"/)?.[1] ?? 'this';
  const title = prompt.match(/This lesson is "([^"]*)"/)?.[1] ?? 'A lesson';
  const paced = /smaller step/.test(prompt) ? ' (This one takes a smaller step, because the last answers were hard.)' : /too easy/.test(prompt) ? ' (This one goes deeper, because the last answers were easy.)' : '';
  const mcq = (question, right) => ({
    type: 'mcq',
    prompt: question,
    options: ['The answer most people guess', right, 'Something that sounds technical', 'None of it matters'],
    correctIndex: 1,
    explanation: `"${right}" is right because that is what the worked example showed.`,
  });
  return {
    title,
    estMinutes: 3,
    takeaway: `In ${course}, "${title.toLowerCase()}" comes down to one cause producing one effect.`,
    segments: [
      { title: 'A small puzzle', type: 'hook', body: `Here is something odd about **${course}**: the obvious explanation is not the real one. Why would that be?${paced}`, questions: [] },
      {
        title: 'One example, start to finish',
        type: 'mechanism',
        body: `Take a single, ordinary case of ${course}.\n\nFirst there is a starting state. Then one thing changes. That change causes the next thing, and only then does the effect you can see turn up.\n\n> This is filler from the fake model. A real model writes a real explanation here.\n\nThe order matters: *cause, then effect*. Swap them and the story stops making sense.`,
        questions: [],
      },
      { title: 'Your guess', type: 'predict', body: 'Now change the starting state and leave everything else alone.', questions: [mcq('What happens to the effect?', 'It changes, because its cause changed')] },
      { title: 'What actually happens', type: 'reveal', body: 'The effect changes, because the thing causing it changed. If you guessed that nothing happens, the belief to drop is that the effect is fixed: it is not, it follows its cause.', questions: [] },
      {
        title: 'Check',
        type: 'check',
        body: '',
        questions: [
          mcq(`In "${title}", what comes first?`, 'The cause'),
          mcq('If the cause is removed, what is left?', 'No effect'),
          { type: 'short_answer', prompt: 'In a sentence: why does the order matter?', expectedAnswer: 'The cause has to come before the effect, because the effect follows from the cause.', explanation: 'The effect follows from its cause, so the cause comes first.' },
        ],
      },
    ],
  };
}

function grade(prompt) {
  const answer = (prompt.match(/<answer>([\s\S]*?)<\/answer>/)?.[1] ?? '').toLowerCase();
  const correct = /cause/.test(answer);
  return {
    feedback: correct ? 'Yes. You have the cause coming before the effect, which is the point.' : 'Not quite. Think about which of the two has to happen first.',
    correct,
    score: correct ? 5 : 1,
  };
}

/** The second marker. It changes its mind for an answer that says which comes first, and for no other. */
function secondLook(prompt) {
  const answer = (prompt.match(/<answer>([\s\S]*?)<\/answer>/)?.[1] ?? '').toLowerCase();
  const correct = /first|before/.test(answer);
  return {
    feedback: correct
      ? 'You are right: you said which one has to come first, and that is the whole point. The wording was different from the reference answer, not the idea.'
      : 'Looking again, the answer still does not say which of the two has to happen first, and that is the idea the question is after.',
    correct,
    score: correct ? 4 : 1,
  };
}

function reply(body) {
  const prompt = body.messages?.at(-1)?.content ?? '';
  if (/^Plan a short course/.test(prompt)) return JSON.stringify(outline(prompt));
  if (/^You are writing lesson/.test(prompt)) return JSON.stringify(lesson(prompt));
  if (/second marker/.test(body.system ?? '')) return JSON.stringify(secondLook(prompt));
  if (/marker/.test(body.system ?? '')) return JSON.stringify(grade(prompt));
  return 'I am the fake tutor, so this is filler. A real one would answer from the lesson text. What part of it would you say in your own words first?';
}

createServer((request, response) => {
  let raw = '';
  request.on('data', (chunk) => (raw += chunk));
  request.on('end', () => {
    if (request.method !== 'POST' || request.url !== '/v1/messages') {
      response.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
      return;
    }
    const text = reply(JSON.parse(raw || '{}'));
    setTimeout(() => {
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text }] }));
    }, DELAY_MS);
  });
}).listen(PORT, () => console.log(`The fake model is listening on http://localhost:${PORT}`));
