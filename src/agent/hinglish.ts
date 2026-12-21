// REQ:BONUS.HINGLISH
/**
 * Lightweight romanized Hinglish detector & culinary synonym hints
 * used by Genie prompt adaptation and unit tests.
 */
const HINGLISH_MARKERS =
  /\b(bhai|yaar|kuch|khana|teekha|teekhi|mirch|mirchi|halka|kam|zyada|jyada|bina|mat|daalna|dalna|ke andar|bhook|lagi|batao|dikhao|mangao|kar do|kardo|bhej do|bhejdo|abhi|nahi|nahin|ruko|haan|pakka|accha|achha|sasta|mehenga|wala|wali|chahiye|moongfali|jhinga|anda|doodh|kaju|badam)\b/i;

export function isHinglishText(text: string): boolean {
  return HINGLISH_MARKERS.test(text);
}

export function extractHinglishHints(text: string): {
  isHinglish: boolean;
  wantsSpicy: boolean;
  wantsMild: boolean;
  budgetMatchInr: number | null;
} {
  const lower = text.toLowerCase();
  const isHinglish = isHinglishText(lower);
  const wantsSpicy = /\b(teekha|teekhi|spicy|mirch|chatpata|masaledar|hot)\b/.test(lower);
  const wantsMild = /\b(halka|kam mirch|mild|less spicy|light|light food)\b/.test(lower);
  const budgetMatch =
    lower.match(/(?:under|below|less than|<=?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/) ??
    lower.match(/(?:₹|rs\.?|inr)?\s*(\d{2,5})\s*(?:ke andar|tak|mein|under)/);
  const budgetMatchInr = budgetMatch?.[1] ? Number(budgetMatch[1]) : null;
  return {
    isHinglish,
    wantsSpicy,
    wantsMild,
    budgetMatchInr:
      budgetMatchInr && Number.isFinite(budgetMatchInr) ? budgetMatchInr : null,
  };
}
