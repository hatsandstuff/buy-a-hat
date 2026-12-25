// A QR code, drawn with half blocks: one character is two squares, one above the other. Only what an invoice needs: the
// smallest code that fits, at the lowest error correction (a screen doesn't get torn or muddy).
//
// The invoice is written as "lightning:LNBC...": the part after the colon in capitals, because a QR code packs capitals
// and digits tighter than it packs anything else.
const CAPITALS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
// For versions 1 to 40 at level L: error correction bytes in each block, and blocks.
const ECC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30,
  30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17,
  18, 19, 19, 20, 21, 22, 24, 25];

const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Where the small alignment squares go, along one side. */
function alignment(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => version * 4 + 10 - (count - 2 - i) * step)];
}

/** Every square a code of this version has for data and error correction, in bytes. */
function capacity(version) {
  const aligned = alignment(version).length;
  const squares = (version * 4 + 17) ** 2 - 3 * 64 - 31 - 2 * (version * 4 + 1)
    - (aligned ? (aligned * aligned - 3) * 25 - (aligned - 2) * 10 : 0) - (version >= 7 ? 36 : 0);
  return Math.floor(squares / 8);
}
const dataBytes = (version) => capacity(version) - ECC[version - 1] * BLOCKS[version - 1];

function times(a, b) {
  let out = 0;
  for (let i = 7; i >= 0; i--) {
    out = (out << 1) ^ ((out >>> 7) * 0x11d);
    out ^= ((b >>> i) & 1) * a;
  }
  return out;
}
function correction(data, length) {
  const divisor = [...Array(length - 1).fill(0), 1];
  for (let i = 0, root = 1; i < length; i++, root = times(root, 2)) {
    for (let j = 0; j < length; j++) divisor[j] = times(divisor[j], root) ^ (divisor[j + 1] ?? 0);
  }
  const rest = Array(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    divisor.forEach((d, i) => { rest[i] ^= times(d, factor); });
  }
  return rest;
}

/** `small` as plain bytes, then `capitals` packed two letters to eleven bits. */
function encode(small, capitals, version) {
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(small.length, version < 10 ? 8 : 16);
  for (const byte of Buffer.from(small, 'latin1')) put(byte, 8);
  put(2, 4);
  put(capitals.length, version < 10 ? 9 : version < 27 ? 11 : 13);
  for (let i = 0; i < capitals.length; i += 2) {
    const [a, b] = [CAPITALS.indexOf(capitals[i]), CAPITALS.indexOf(capitals[i + 1] ?? '')];
    if (i + 1 < capitals.length) put(a * 45 + b, 11); else put(a, 6);
  }
  const room = dataBytes(version) * 8;
  if (bits.length > room) return null;
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);
  return Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));
}

/** The data cut into blocks, each with its error correction, then dealt out like cards. */
function interleave(data, version) {
  const [blocks, ecc] = [BLOCKS[version - 1], ECC[version - 1]];
  const total = capacity(version);
  const short = Math.floor(total / blocks) - ecc;
  const shortBlocks = blocks - (total % blocks);
  const parts = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const length = short + (i < shortBlocks ? 0 : 1);
    const part = data.slice(at, at + length);
    at += length;
    parts.push({ part, extra: correction(part, ecc) });
  }
  const out = [];
  for (let i = 0; i <= short; i++) for (const { part } of parts) if (i < part.length) out.push(part[i]);
  for (let i = 0; i < ecc; i++) for (const { extra } of parts) out.push(extra[i]);
  return out;
}

/** How hard a pattern is to read: long runs, solid squares, things that look like a corner, and too much of one shade. */
function penalty(grid) {
  const size = grid.length;
  let score = 0;
  const columns = grid.map((_, x) => grid.map((row) => row[x]));
  for (const line of [...grid, ...columns]) {
    const text = line.map(Number).join('');
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    for (let i = 0; i + 11 <= size; i++) {
      const eleven = text.slice(i, i + 11);
      if (eleven === '10111010000' || eleven === '00001011101') score += 40;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      dark += grid[y][x];
      if (x && y && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}

/** Rows of 0 and 1 (1 is dark), or null when it is too long for any QR code. */
export function qr(small, capitals) {
  let version = 1;
  let data = null;
  for (; version <= 40; version++) if ((data = encode(small, capitals, version))) break;
  if (!data) return null;

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(0));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = Number(dark);
    fixed[y][x] = true;
  };
  const square = (cx, cy, reach, light) => {
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      set(cx + x, cy + y, !light.includes(Math.max(Math.abs(x), Math.abs(y))));
    }
  };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) square(x, y, 4, [2, 4]);
  const places = alignment(version);
  for (const x of places) for (const y of places) {
    if ((x === 6 && (y === 6 || y === size - 7)) || (x === size - 7 && y === 6)) continue;
    square(x, y, 2, [1]);
  }
  const format = (mask) => {
    const value = 0b01 << 3 | mask;
    let rest = value;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((value << 10) | rest) ^ 0x5412;
    const bit = (i) => (bits >>> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  format(0);
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, (bits >>> i) & 1);
      set(b, a, (bits >>> i) & 1);
    }
  }

  // Up and down in columns two wide, right to left, stepping over the timing line.
  const bytes = interleave(data, version);
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (fixed[y][x]) continue;
        grid[y][x] = ((bytes[i >>> 3] ?? 0) >>> (7 - (i & 7))) & 1;
        i++;
      }
    }
  }

  const masked = (mask) => grid.map((row, y) => row.map((v, x) => (fixed[y][x] ? v : v ^ Number(MASKS[mask](x, y)))));
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    format(mask);
    const tried = masked(mask);
    const score = penalty(tried);
    if (!best || score < best.score) best = { score, tried };
  }
  return best.tried;
}

/** The code as lines of text, with its pale border. `ink` is the shade the characters themselves come out in: 'dark'
 *  when we have set the colours, or on a pale terminal; 'light' on a dark terminal we may not colour. */
export function draw(grid, { ink = 'dark', border = 4 } = {}) {
  const size = grid.length;
  const inked = (x, y) => (grid[y]?.[x] === 1) === (ink === 'dark');
  const lines = [];
  for (let y = -border; y < size + border; y += 2) {
    let line = '';
    for (let x = -border; x < size + border; x++) {
      const [top, bottom] = [inked(x, y), y + 1 < size + border ? inked(x, y + 1) : ink === 'light'];
      line += top ? (bottom ? '█' : '▀') : bottom ? '▄' : ' ';
    }
    lines.push(line);
  }
  return lines;
}
