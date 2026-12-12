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
    // A topic that takes a desk gets the note a real planner would write for it.
    ...(/calculus|proofs|build an? app/i.test(topic)
      ? { scope: 'This course is about making calculus finally make sense: what the ideas mean and why the methods work. Working long problems takes pen, paper and an hour, which is more than a sitting here is for.' }
      : {}),
    lessons: lessons.map((name) => ({ title: name, aim: `Explain "${name.toLowerCase()}" for ${topic} in your own words.` })),
  };
}

/** A lesson written as a section of a textbook, with one of everything the page sets apart, so each can be seen. */
function chapter(prompt) {
  const title = prompt.match(/This lesson is "([^"]*)"/)?.[1] ?? 'A lesson';
  const fence = '```';
  return {
    title,
    estMinutes: 9,
    takeaway: 'A program keeps track of the functions it is in the middle of on a stack, adding one when a function is called and taking it off when it returns.',
    segments: [
      {
        title: 'What a call stack is for',
        type: 'mechanism',
        body: [
          'A running program is almost always in the middle of several things at once. A function that draws a page calls one that lays out a paragraph, which calls one that measures a word. When the innermost of these finishes, the program has to pick up exactly where it left off in the one that called it. The **call stack** is the record that makes this possible.',
          'Each time a function is called, the program writes down where it was and what it was holding, in a block called a **stack frame**, and puts that frame on top of the pile. When the function returns, its frame is taken off and the program resumes from the frame beneath.',
          `${fence}diagram\n{"kind":"stack","title":"The stack while a word is being measured","items":["measureWord()","layoutParagraph()","drawPage()","main()"]}\n${fence}`,
          'Only the top frame is ever active. Everything under it is waiting.',
          '> **Key idea:** The stack is last in, first out. The function called most recently is always the first to finish.',
        ].join('\n\n'),
        questions: [],
      },
      {
        title: 'How deep it can go',
        type: 'mechanism',
        body: [
          'A stack is given a fixed amount of memory when a thread starts, commonly between one and eight megabytes. Every frame uses some of it: the return address, the arguments, and the local variables of that call.',
          'If each frame of a function takes 64 bytes and the stack has one megabyte, the number of calls that fit is',
          `${fence}math\n1,048,576 ÷ 64 = 16,384 frames\n${fence}`,
          'which is why a function that calls itself without ever stopping fails quickly and always in the same way: a **stack overflow**.',
          `${fence}diagram\n{"kind":"bars","title":"Default stack size for a new thread","unit":"MB","bars":[{"label":"Windows","value":1},{"label":"macOS, main thread","value":8},{"label":"Linux","value":8}]}\n${fence}`,
          '> **Note:** These are defaults, and a program may ask for more or less. The principle does not change: the stack is finite.',
        ].join('\n\n'),
        questions: [],
      },
      {
        title: 'Following one call through',
        type: 'apply',
        body: [
          'Take a function that adds the numbers from 3 down to 1 by calling itself.',
          `${fence}diagram\n{"kind":"flow","title":"sum(3), call by call","steps":["sum(3) is called and waits for sum(2)","sum(2) is called and waits for sum(1)","sum(1) returns 1","sum(2) returns 2 + 1 = 3","sum(3) returns 3 + 3 = 6"]}\n${fence}`,
          'Three frames are pushed before any is popped, and they come off in the opposite order from the one they went on in.',
          `${fence}diagram\n{"kind":"compare","title":"Stack and heap","columns":["Stack","Heap"],"rows":[{"label":"Freed","values":["when the function returns","when the program says so"]},{"label":"Size","values":["small and fixed","large and growing"]},{"label":"Holds","values":["calls in progress","data that outlives a call"]}]}\n${fence}`,
          '> **Example:** A debugger\'s "stack trace" is this pile printed out, top frame first.',
        ].join('\n\n'),
        questions: [],
      },
      {
        title: 'Questions',
        type: 'check',
        body: '',
        questions: [
          { type: 'mcq', prompt: 'Which frame on the call stack is active?', options: ['The oldest one', 'The one on top', 'All of them at once', 'The largest one'], correctIndex: 1, explanation: 'Only the top frame runs. The others are waiting for it to return.' },
          { type: 'mcq', prompt: 'What causes a stack overflow?', options: ['A function returning too early', 'Too many frames for the memory the stack was given', 'Two functions with the same name'], correctIndex: 1, explanation: 'The stack has a fixed size, and each call uses some of it.' },
          { type: 'short_answer', prompt: 'In a sentence: what happens to a function\'s frame when the function returns?', expectedAnswer: 'It is taken off the top of the stack and the program resumes in the function beneath.', explanation: 'Returning pops the frame, and the caller carries on.' },
        ],
      },
    ],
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
      { title: `What ${title.toLowerCase()} comes down to`, type: 'hook', body: `In **${course}**, this comes down to one cause producing one effect. The rest of the lesson shows why, in the way the [scientific method](term "A way of finding things out by guessing, testing the guess and keeping only what survives.") would have it.${paced}\n\n> **Try it:** Say the name of this lesson under your breath. If you heard it, it worked. This is filler from the fake model.`, questions: [] },
      {
        title: 'One example, start to finish',
        type: 'mechanism',
        body: `Take a single, ordinary case of ${course}.\n\nFirst there is a starting state. Then one thing changes. That change causes the next thing, and only then does the effect you can see turn up.\n\n> This is filler from the fake model. A real model writes a real explanation here.\n\nThe order matters: *cause, then effect*. Swap them and the story stops making sense.${asides(prompt)}`,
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

/** Topics to study next: a few made from what the prompt says was studied, so a page has something that looks the part. */
function suggestions(prompt) {
  const studied = [...prompt.matchAll(/^- (.+?) \(asked for as/gm)].map((found) => found[1]);
  const made = studied.flatMap((title) => [`More ${title.toLowerCase()}`, `${title} in practice`, `Beyond ${title.toLowerCase()}`]);
  return { topics: made.slice(0, 8) };
}

/** The two asides the prompt points this lesson at, as boxes of filler, so the boxes change from lesson to lesson here as they do for real. */
function asides(prompt) {
  const pointed = /reach first for "([^"]+)" and "([^"]+)"/.exec(prompt);
  const kinds = pointed ? [pointed[1], pointed[2]] : ['The obvious question', 'Weird but true'];
  const boxes = kinds.map((kind) => `\n\n> **${kind}:** This is filler from the fake model. A real one writes a true "${kind.toLowerCase()}" box here.`).join('');
  // And a photo to be looked up, so the page can be seen to show one.
  // A formula with its key, where the lesson's writer is asked for one, so the page can be seen to have it ready.
  const formula = prompt.includes('add its KEY') ? '\n\nFiller from the fake model, to show a formula:\n\n```math\nr_s = 2GM / c^2\n# r_s | the Schwarzschild radius, the size of the point of no return\n# G | the gravitational constant\n# M | the mass of the black hole\n# c | the speed of light, about 300,000 km each second\n```' : '';
  return `${boxes}${formula}\n\n> **Photo:** Messier 87 | Filler from the fake model: the first picture ever made of a black hole, in the galaxy M87.`;
}

function reply(body) {
  const prompt = body.messages?.at(-1)?.content ?? '';
  if (/^Suggest topics for this learner/.test(prompt)) return JSON.stringify(suggestions(prompt));
  if (/^Suggest what this learner should study next/.test(prompt)) {
    const title = /just finished: (.+?) \(asked for as/.exec(prompt)?.[1] ?? 'That';
    return JSON.stringify({ topics: [`${title} in practice`, `More ${title.toLowerCase()}`, `Beyond ${title.toLowerCase()}`, `The history of ${title.toLowerCase()}`] });
  }
  if (/^Plan a short course/.test(prompt)) return JSON.stringify(outline(prompt));
  if (/^You are writing lesson/.test(prompt)) return JSON.stringify(/SECTION OF A TEXTBOOK/.test(prompt) ? chapter(prompt) : lesson(prompt));
  // A look-up: a line that says it is filler, with the phrase in it so the page can be seen to show what was asked.
  if (/what a word or phrase means/.test(body.system ?? '')) {
    const phrase = /Phrase to explain: (.+)$/m.exec(prompt)?.[1] ?? 'that';
    return `Filler from the fake model: what "${phrase}" means as this passage uses it, in a sentence or two of plain words.`;
  }
  // A formula's symbols: its letters, each with a line of filler, so the page can be seen to list them.
  if (/each symbol in a formula/.test(body.system ?? '')) {
    const formula = prompt.split('Formula:\n')[1] ?? '';
    const letters = [...new Set(formula.match(/[A-Za-z]+(?:_[A-Za-z0-9]+)?/g) ?? ['x'])].slice(0, 6);
    return JSON.stringify({ symbols: letters.map((symbol) => ({ symbol, means: `filler from the fake model for what ${symbol} stands for here` })) });
  }
  if (/second marker/.test(body.system ?? '')) return JSON.stringify(secondLook(prompt));
  if (/marker/.test(body.system ?? '')) return JSON.stringify(grade(prompt));
  return 'I am the fake tutor, so this is filler. A real one would answer from the lesson text. What part of it would you say in your own words first?';
}

createServer((request, response) => {
  let raw = '';
  request.on('data', (chunk) => (raw += chunk));
  request.on('end', () => {
    // Wikipedia, for a lesson's photo, on a machine that cannot reach it: one article with one free picture,
    // whatever was looked up. Set WIKIPEDIA_API_URL to this server's address to use it.
    if (request.method === 'GET' && request.url?.startsWith('/w/api.php')) {
      const asked = new URL(request.url, 'http://localhost').searchParams;
      const pages = asked.get('prop') === 'imageinfo'
        ? [{ imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/File:Black_hole_-_Messier_87_crop_max_res.jpg', extmetadata: { Artist: { value: 'Event Horizon Telescope' }, LicenseShortName: { value: 'CC BY 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0' } } }] }]
        : [{ title: asked.get('gsrsearch') ?? 'Messier 87', index: 1, pageimage: 'Black_hole_-_Messier_87_crop_max_res.jpg', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Black_hole_-_Messier_87_crop_max_res.jpg/960px-Black_hole_-_Messier_87_crop_max_res.jpg', width: 960, height: 960 } }];
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ query: { pages } }));
      return;
    }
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
