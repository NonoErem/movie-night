/** The languages Gemini words its reasons in, so any screen can show them. */
export const WHY_LANGUAGES = ['en', 'fr'] as const;

export type WhyLanguage = (typeof WHY_LANGUAGES)[number];

/** What Gemini guesses one viewer would give a film, going by what they wrote about others. */
export interface Taste {
  stars: number;
  why: Record<WhyLanguage, string>;
}

/** Film id, then member id. */
export type Tastes = Map<number, Map<string, Taste>>;
