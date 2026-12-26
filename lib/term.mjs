// Text on a terminal: how wide it is, where to cut it, and colour for those who want it.

/** Columns one character takes: none for a combining mark, two for wide East Asian letters and emoji. */
function columns(char) {
  if (/^[\p{Mn}\p{Me}\p{Cf}]$/u.test(char)) return 0;
  const c = char.codePointAt(0);
  const wide = c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3)
    || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60)
    || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd));
  return wide ? 2 : 1;
}
export const widthOf = (text) => [...text].reduce((n, c) => n + columns(c), 0);

export function cut(text, width) {
  if (widthOf(text) <= width) return text;
  let out = '';
  let used = 0;
  for (const c of text) {
    if (used + columns(c) > width - 1) break;
    used += columns(c);
    out += c;
  }
  return width > 0 ? `${out}…` : '';
}
export const pad = (text, width) => text + ' '.repeat(Math.max(0, width - widthOf(text)));

/** Words onto lines of at most `width`, each indented as the first was. A word longer than a line (a link) is left whole, so it can still be copied. */
export function wrap(text, width) {
  return text.split('\n').flatMap((line) => {
    const indent = /^ */.exec(line)[0];
    const [first, ...words] = line.slice(indent.length).split(' ');
    const out = [indent + first];
    for (const word of words) {
      if (widthOf(out.at(-1)) + 1 + widthOf(word) > width) out.push(indent + word);
      else out[out.length - 1] += ` ${word}`;
    }
    return out;
  });
}

const CODES = { bold: '1', dim: '2', orange: '38;5;208', blue: '34', brown: '38;5;137', green: '32', red: '31' };
/** The same for a terminal that only says it has the first sixteen colours. */
const FEW = { ...CODES, orange: '33', brown: '33' };

/** Whether it has 256 colours or more, as far as it says. */
const manyColours = (env) => /256|direct|kitty|ghostty|alacritty/.test(env.TERM ?? '') || !!env.COLORTERM || !!env.WT_SESSION;

/** Whether to colour, by the usual rules: NO_COLOR (no-color.org) wins, then a dumb terminal, then not being one. */
export const wantsColour = (env, out) => !env.NO_COLOR && env.TERM !== 'dumb' && !!out.isTTY;

export const painter = (on, env = {}) => {
  const codes = manyColours(env) ? CODES : FEW;
  return (style, text) => (on && text && codes[style] ? `\u001b[${codes[style]}m${text}\u001b[0m` : text);
};

/** Black on white whatever the terminal's own colours are, which is what a phone's camera wants. */
export const inkOnPaper = (text) => `\u001b[38;5;16;48;5;231m${text}\u001b[0m`;
