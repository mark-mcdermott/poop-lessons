/// <reference path="../.astro/types.d.ts" />

/** True wherever the in-process database may be opened: everywhere but a Vercel build. */
declare const __LOCAL_DATABASE__: boolean;

interface ImportMetaEnv {
  /** `clean` builds the edition for the app stores, which does not swear. Anything else is the website. */
  readonly PUBLIC_EDITION?: string;
}
