/**
 * Does a fix ask for a NEW picture on a slide? A slide's approved picture is kept as it is unless the person asked for a
 * different one: the robot has to write a `picture` for every slide of a carousel with painted pictures, and when only the
 * words or a logo change it fills the field with a filler («Approved image kept unchanged; no text.») — painted as if it
 * were a brief, that repainted all six pictures with only the new logo to look at, and the character changed (إيمان,
 * 2 Dec 2026: «يرجع يولد الصور من جديد وغير في الشخصية بعد»).
 *
 * Pure (no I/O): `next` is what the robot wrote, `before` the picture the slide was painted from, `said` the person's
 * message.
 */

/** A picture text that says «keep it» instead of describing a picture. */
const KEEP_TEXT = /\bunchanged\b|\bas[ -]is\b|\bno (new )?(picture|image|painting|change)s?\b|\bnot (be )?(re-?drawn|re-?painted|re-?generated|changed)\b|\bkeep (the )?(same|approved|existing|current|original)\b|\b(same|approved|existing|current|original) (image|picture)\b[^.]{0,60}\b(kept|keep|stays?|remains?|reused?)\b|^\s*(the )?(approved|existing|current|original) (image|picture)\b/i;

/** The person said not to paint the pictures again («لا تعيد رسم أي صورة»، «الصور معتمدة»، «بدون إعادة رسم»). */
const NO_REPAINT = new RegExp(
  [
    "(?<![\\u0621-\\u064A])(?:لا|ما|مب|مو)\\s*(?:ت|أ|ا)?(?:عيد|عد|عيدي|رسم|ولّ?د|غيّ?ر)\\S*\\s*(?:ال|أي|اي|كل|ولا)?\\s*(?:رسم|رسمة|صور|صورة|توليد)",
    "بدون\\s*(?:إ|ا)عادة\\s*(?:رسم|توليد)",
    "do(?:n't| not)\\s*(?:re-?)?(?:draw|paint|generate|redo)",
  ].join("|"),
  "i",
);

/** The person said not to repaint (with an exception in the same message — «إلا الشريحة ٣» — it is not a blanket no). */
export const saidNoRepaint = (said: string): boolean => {
  const t = said.replace(/[ًٌٍَُِّْ]/g, "");
  return NO_REPAINT.test(t) && !/(?:إلا|الا|ماعدا|عدا)\s|\bexcept\b/i.test(t);
};

/**
 * True when `next` is a picture to paint again: it is written, it is not the picture the slide already has, it is not a
 * «keep it» filler, and the person did not say to leave the pictures alone.
 */
export function isNewPicture(next: unknown, before = "", said = ""): boolean {
  if (typeof next !== "string") return false;
  const t = next.trim();
  if (!t) return false;
  if (t.slice(0, 3000) === before.trim()) return false;
  if (KEEP_TEXT.test(t) && t.length < 240) return false;
  if (saidNoRepaint(said)) return false;
  return true;
}
