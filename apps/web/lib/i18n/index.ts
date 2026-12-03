import { en } from "./en.ts";
import { hi } from "./hi.ts";
import type { Lang, Messages } from "./types.ts";

export { HOME, isLang, LANGS } from "./types.ts";
export type { Lang, Messages, Station } from "./types.ts";

const ALL: Record<Lang, Messages> = { en, hi };

/** The landing page's words in one language (stage 22a, D120). */
export function messages(lang: Lang): Messages {
  return ALL[lang];
}

/** The pages in Hindi: the landing page (D120) and the safety guide (D180). */
const HINDI_PATHS = new Set(["/hi", "/hi/safety"]);

/** The page's language from the request's path. */
export function langForPath(pathname: string): Lang {
  return HINDI_PATHS.has(pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname) ? "hi" : "en";
}
