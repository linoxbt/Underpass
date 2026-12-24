/*
 * Runs before any of the app's own code. Zod builds object parsers with `new Function` unless
 * told not to, and the first schema it builds tests for that with `Function("")`. The site's
 * CSP allows no eval, so every page logged a violation. Zod keeps its settings on this global
 * (what `z.config()` writes); the web app doesn't depend on zod directly, so the flag is set
 * here, before @underpass/core builds its schemas.
 */
const zod = globalThis as { __zod_globalConfig?: { jitless?: boolean } };
(zod.__zod_globalConfig ??= {}).jitless = true;
