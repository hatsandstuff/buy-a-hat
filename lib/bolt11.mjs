// Reads a Lightning invoice (BOLT11), so that what goes on your screen can be held against the price you agreed to. It
// checks the invoice was not garbled on the way (its checksum), which network it is for, how much it asks for and when
// it runs out. It does not check the signature: your wallet does that.
const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const DEFAULT_EXPIRY_SECONDS = 3600;
const EXPIRY_FIELD = LETTERS.indexOf('x');
const SIGNATURE_WORDS = 104;
/** How many thousandths of a sat one unit of each letter is ("p" is a tenth of one). */
const MSATS = { '': 100_000_000_000n, m: 100_000_000n, u: 100_000n, n: 100n };

export function checksum(words) {
  let c = 1;
  for (const w of words) {
    const top = c >>> 25;
    c = ((c & 0x1ffffff) << 5) ^ w;
    GENERATORS.forEach((g, i) => { if ((top >>> i) & 1) c ^= g; });
  }
  return c >>> 0;
}
export const prefixWords = (prefix) => [...prefix].map((c) => c.charCodeAt(0) >>> 5)
  .concat(0, [...prefix].map((c) => c.charCodeAt(0) & 31));

const number = (words) => words.reduce((n, w) => n * 32 + w, 0);

/** { network, sats, expiresAt } or null when it isn't a whole, undamaged invoice. `sats` is null when it names no
 *  amount; it is rounded up, as a wallet would have to. */
export function readInvoice(text) {
  if (typeof text !== 'string' || (text !== text.toLowerCase() && text !== text.toUpperCase())) return null;
  const invoice = text.toLowerCase();
  const split = invoice.lastIndexOf('1');
  const prefix = invoice.slice(0, split);
  const head = /^ln(bcrt|bc|tbs|tb)(?:(\d{1,12})([munp]?))?$/.exec(prefix);
  const words = [...invoice.slice(split + 1)].map((c) => LETTERS.indexOf(c));
  if (split < 1 || !head || words.includes(-1) || checksum([...prefixWords(prefix), ...words]) !== 1) return null;
  const data = words.slice(0, -6);
  if (data.length < 7 + SIGNATURE_WORDS) return null;

  let sats = null;
  if (head[2] !== undefined) {
    const n = BigInt(head[2]);
    if (head[3] === 'p' && n % 10n !== 0n) return null;
    const msats = head[3] === 'p' ? n / 10n : n * MSATS[head[3]];
    sats = Number((msats + 999n) / 1000n);
  }

  let expiry = DEFAULT_EXPIRY_SECONDS;
  const end = data.length - SIGNATURE_WORDS;
  for (let at = 7; at + 3 <= end;) {
    const length = data[at + 1] * 32 + data[at + 2];
    if (at + 3 + length > end) return null;
    if (data[at] === EXPIRY_FIELD) expiry = number(data.slice(at + 3, at + 3 + length));
    at += 3 + length;
  }
  return { network: head[1], sats, expiresAt: (number(data.slice(0, 7)) + expiry) * 1000 };
}
