/// <reference path="../.astro/types.d.ts" />

/** True wherever the in-process database may be opened: everywhere but a Vercel build. */
declare const __LOCAL_DATABASE__: boolean;
