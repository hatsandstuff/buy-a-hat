// Nothing the shop (or anyone pretending to be it) sends may move your cursor, recolour your screen or reorder your
// text. Every string that arrives goes through clean() before anything else looks at it.

// C0 and C1 controls and DEL; soft hyphen; Arabic letter mark; zero-width marks and direction overrides; line and
// paragraph separators; invisible operators and isolates; interlinear marks; the byte order mark; tag characters.
const UNPRINTABLE =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;
const LONGEST = 4000;

export const clean = (value, max = LONGEST) =>
  String(value ?? '').toWellFormed().replace(/[\t\r\n]+/g, ' ').replace(UNPRINTABLE, '').slice(0, max).toWellFormed();

/** A whole JSON answer with every string in it cleaned, names included. */
export function cleanAll(value, depth = 0) {
  if (typeof value === 'string') return clean(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 20) return null;
  if (Array.isArray(value)) return value.map((v) => cleanAll(v, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [clean(k, 200), cleanAll(v, depth + 1)]));
}
