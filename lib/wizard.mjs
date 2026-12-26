// The wizard, and his lightning. He is drawn once, by hand; the bolts are different every time. Nothing here touches the
// terminal: `scenes` gives the pictures and how long each stays up, and ui.mjs shows them.

// `ink` is the colour of the character above it: b blue, w bold, s the staff, o orange (what glows: the orb, his eyes,
// the stars on his hat).
const DRAWING = [
  String.raw`                 __               `, '                 bb               ',
  String.raw`              .-'  '-.            `, '              bbb  bbb            ',
  String.raw`             /    .-. \           `, '             b    bbb b           ',
  String.raw`            /    /   '-'          `, '            b    b   bbb          ',
  String.raw`           /  *  \                `, '           b  o  b                ',
  String.raw`          /       \            .-.`, '          b       b            ooo',
  String.raw`         /      *  \          ( @ )`, '         b      o  b          o o o',
  String.raw`        /___________\          '-'`, '        bbbbbbbbbbbbb          ooo',
  String.raw`  _.-~''=============''~-._    _H_`, '  bbbbbbbbbbbbbbbbbbbbbbbbb    sss',
  String.raw`  '~-.._ \\__   __// _..-~'   (_H_)`, '  bbbbbb wwww   wwww bbbbbb   wwsww',
  String.raw`       /| <o> | <o> |\       .-'H`, '       bw wow w wow wb       bbbs',
  String.raw`      / (.--~(_)~--.) \___.-'  .H`, '      b wwwwwwwwwwwww bbbbbbb  bs',
  String.raw`     /  {(  '~~~'  )}       .-' H`, '     b  ww  wwwww  ww       bbb s',
  String.raw`    /   {( ( ( ) ) )}   _.-'    H`, '    b   ww w w w w ww   bbbb    s',
  String.raw`   /  :  \( ( | ) )/  |         H`, '   b  b  ww w w w ww  b         s',
  String.raw`  /   :   \( ( ) )/ :  \        H`, '  b   b   ww w w ww b  b        s',
  String.raw` /   :     \( | )/   :  \       H`, ' b   b     ww w ww   b  b       s',
  String.raw`/____:______\_v_/____:___\      H`, 'bbbbbbbbbbbbwwwwwbbbbbbbbb      s',
];
export const WIZARD = DRAWING.flatMap((art, i) => (i % 2 ? [] : [{ art, ink: DRAWING[i + 1] }]));

export const WIDE = 60;
export const HIGH = WIZARD.length;
/** The narrowest he is drawn: all of him and his staff, with the lightning cut short. */
export const NARROW = 40;
const ORB = { x: 32, y: 6 }; // between the two columns he holds it in

/** One bolt, a row at a time from the top. `at` is the edge between two columns, so each stroke starts where the last
 *  one ended. `towards` is where it has to be by the last row. */
function bolt(random, { at, from, to, towards, forks = 0, lean = 0 }) {
  const cells = [];
  for (let y = from; y <= to; y++) {
    const rows = to - y + 1;
    const off = towards === undefined ? lean * rows : towards - at;
    const near = Math.abs(off) < rows;
    let way = near ? (random() < 0.5 + off / (2 * rows) ? 1 : -1) : Math.sign(off);
    if (near && random() < 0.12) way = 0;
    if (!near && rows > 2 && Math.abs(off) < 2 * rows && random() < 0.4) way = -way; // a kink
    if (way === 0) cells.push({ x: at, y, c: '|' });
    else { cells.push({ x: way > 0 ? at : at - 1, y, c: way > 0 ? '\\' : '/' }); at += way; }
    // Now and then it runs along flat before the next row, further if it has further to go.
    const along = way || 1;
    const flat = near ? (random() < 0.3 ? 1 : 0) : way !== Math.sign(off) ? 0 : rows === 2 ? Math.abs(off) - 2 : Math.ceil(Math.abs(off) / rows) - 1;
    for (let n = rows > 1 ? flat : 0; n > 0; n--) {
      cells.push({ x: along > 0 ? at : at - 1, y, c: '_' });
      at += along;
    }
    if (forks && y > from && y < to - 1 && random() < 0.55) {
      forks--;
      const side = way > 0 ? -1 : 1;
      cells.push(...bolt(random, { at, from: y + 1, to: Math.min(to, y + 2 + Math.floor(random() * 4)), lean: side }));
    }
  }
  return cells;
}

/** The pictures, first to last: each is `{ ms, rows }`, and a row is `[character, ink]` for every column. The last is the one that stays.
 *  `short`: one strike, for when he has already been introduced. */
export function scenes({ columns = WIDE, short = false, random = Math.random } = {}) {
  const width = Math.min(WIDE, columns);
  const picture = (ms, { bolts = [], lit = true, upTo = HIGH } = {}) => {
    const rows = WIZARD.map(({ art, ink }, y) => Array.from({ length: width }, (_, x) => {
      const c = y < upTo ? art[x] ?? ' ' : ' ';
      const i = c === ' ' ? ' ' : ink[x];
      return [c, i === 'o' && !lit ? 'd' : i];
    }));
    for (const { cells, ink } of bolts) for (const { x, y, c } of cells) {
      if (rows[y]?.[x]?.[0] === ' ' && y < upTo) rows[y][x] = [c, ink];
    }
    return { ms, rows };
  };
  const sky = () => bolt(random, { at: 38 + Math.floor(random() * 11), from: 0, to: ORB.y - 2, towards: ORB.x, forks: 2 });
  const ground = (towards) => bolt(random, { at: ORB.x + 3, from: ORB.y + 1, to: HIGH - 1, towards, forks: 3 });
  const grown = (cells, row) => cells.filter((c) => c.y <= row);

  const all = [];
  if (!short) for (const upTo of [4, 8, 12, HIGH]) all.push(picture(60, { upTo, lit: false }));
  if (!short) all.push(picture(200, { lit: false }));
  // Down from the sky into the orb, then out of it to the ground, twice.
  const strikes = short ? [[56]] : [[46], [58, 42]];
  let last = [];
  for (const [n, ends] of strikes.entries()) {
    const lit = short || n > 0;
    const down = sky();
    for (const row of [1, 3]) all.push(picture(45, { lit, bolts: [{ cells: grown(down, row), ink: 'w' }] }));
    const out = ends.map(ground);
    all.push(picture(70, { bolts: [{ cells: down, ink: 'w' }] }));
    for (const row of [10, 14]) all.push(picture(45, { bolts: [{ cells: down, ink: 'w' }, ...out.map((o) => ({ cells: grown(o, row), ink: 'w' }))] }));
    last = [down, ...out];
    all.push(picture(130, { bolts: last.map((cells) => ({ cells, ink: 'w' })) }));
    all.push(picture(170, { bolts: last.map((cells) => ({ cells, ink: 'o' })) }));
    if (n < strikes.length - 1) all.push(picture(260));
  }
  all.push(picture(0, { bolts: last.map((cells) => ({ cells, ink: 'o' })) }));
  return all;
}
