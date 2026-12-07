import { useEffect, useState, type ReactNode } from 'react';

/** A language as a browser's voices are named for: "fr", "pt-BR". Anything else is not spoken. */
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

/**
 * A word of another language that can be heard. It is said by the reader's
 * own device, which has voices for most languages, so there is no recording
 * to keep and nothing a lesson's writer can get wrong but the word and which
 * language it is. Where a device cannot speak at all, the word is simply
 * shown, in italics as any word of another language is.
 */
export function SayWord({ language, children, words }: { language: string; children: ReactNode; words: string }) {
  const [can, setCan] = useState(false);
  const [saying, setSaying] = useState(false);
  useEffect(() => {
    setCan(typeof window !== 'undefined' && 'speechSynthesis' in window && LANGUAGE.test(language) && words.trim() !== '');
  }, [language, words]);

  function say() {
    const speech = window.speechSynthesis;
    const said = new SpeechSynthesisUtterance(words);
    said.lang = language;
    // A voice of that language, if the device has one. Without it the device chooses, by the language alone.
    const voice = speech.getVoices().find((each) => each.lang.toLowerCase().startsWith(language.toLowerCase().slice(0, 2)));
    if (voice) said.voice = voice;
    // A little slower than speech, so the sounds can be told apart.
    said.rate = 0.85;
    said.onend = said.onerror = () => setSaying(false);
    speech.cancel();
    setSaying(true);
    speech.speak(said);
  }

  return (
    <span className="say" lang={language}>
      <em>{children}</em>
      {can && (
        <button type="button" className="say-button" data-saying={saying} onClick={say} aria-label={`Hear "${words}"`} title="Hear it">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor" />
            <path d="M13 7a4 4 0 0 1 0 6M15 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </span>
  );
}
