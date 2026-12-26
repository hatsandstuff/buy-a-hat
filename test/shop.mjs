// A stand-in shop for the tests: the same answers as the real API, a stand-in terminal, and a person to type into it.
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { PassThrough } from 'node:stream';
import { checksum, prefixWords } from '../lib/bolt11.mjs';
import { main } from '../lib/main.mjs';

const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const words = (n, length) => Array.from({ length }, (_, i) => Math.floor(n / 32 ** (length - 1 - i)) % 32);

/** An invoice for `sats` that is right in every way but its signature. `network`: bcrt can't be paid by anyone. */
export function invoice(sats, { seconds = 600, network = 'bcrt', made = Date.now() } = {}) {
  const field = (letter, value) => [LETTERS.indexOf(letter), ...words(value.length, 2), ...value];
  const data = [
    ...words(Math.floor(made / 1000), 7), ...field('p', Array(52).fill(7)), ...field('x', words(seconds, 2)), ...Array(104).fill(9),
  ];
  const prefix = `ln${network}${sats === null ? '' : `${sats * 10}n`}`;
  const sum = (checksum([...prefixWords(prefix), ...data, 0, 0, 0, 0, 0, 0]) ^ 1) >>> 0;
  return `${prefix}1${[...data, ...Array.from({ length: 6 }, (_, i) => (sum >>> (5 * (5 - i))) & 31)].map((w) => LETTERS[w]).join('')}`;
}

export const TOKEN = 'abcdefgh-TOKEN_1234';
export const TOTAL = 80_000;

/** A shop on this machine. `shop.on.quote`, `.order` and `.status` change what it says: each takes (request number, body)
 *  and returns { status, json }, or 'drop' to hang up without a word, or nothing for the usual answer. */
export async function standIn(t) {
  const shop = { asked: [], on: {}, status: 'awaiting_payment', seconds: 600, holds: 420 };
  const count = (path) => shop.asked.filter((a) => a.path === path).length;
  shop.count = count;
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    const url = new URL(req.url, shop.base);
    const body = text ? JSON.parse(text) : undefined;
    const path = url.pathname.startsWith('/api/orders/') ? 'status' : url.pathname.slice(5);
    shop.asked.push({ path, url, body, agent: req.headers['user-agent'] });
    const said = await shop.on[path]?.(count(path), body, url) ?? usual(path, url, body);
    if (said === 'drop') { req.socket.destroy(); return; }
    res.writeHead(said.status ?? 200, { 'content-type': 'application/json', ...said.headers });
    res.end(typeof said.json === 'string' ? said.json : JSON.stringify(said.json));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  shop.base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.closeAllConnections(); server.close(); });

  const products = JSON.parse(readFileSync(new URL('products.json', import.meta.url), 'utf8').replaceAll('SHOP', shop.base));
  shop.order = (over = {}) => ({
    order_id: 'HS-TEST01', status: shop.status, paid: false, total_sats: TOTAL,
    order_page: `${shop.base}/order/HS-TEST01?t=${TOKEN}`, status_url: `${shop.base}/api/orders/HS-TEST01?t=${TOKEN}`,
    payment: {
      amount_sats: TOTAL + 6, lightning_invoice: shop.invoice ??= invoice(TOTAL + 6, { seconds: shop.seconds }),
      expires_at: new Date(Date.now() + shop.seconds * 1000).toISOString(), pay_page: `${shop.base}/pay/x?t=${TOKEN}`,
    },
    ...over,
  });
  shop.quote = (over = {}) => ({
    quote_id: `q_${count('quote')}`, total_sats: TOTAL, approx_gbp: 30.5,
    order_by: new Date(Date.now() + shop.holds * 1000).toISOString(),
    items: [{ name: '21M cap, Navy', quantity: 1 }], delivery_working_days: [5, 12],
    breakdown: { items_gbp: 25, delivery_gbp: 5.5, offer: null, total_gbp: 30.5, total_sats: TOTAL }, ...over,
  });
  function usual(path, url) {
    if (path === 'products') {
      const code = url.searchParams.get('region') || 'GB';
      if (code === 'KP') return { status: 400, json: { error: "region: our maker doesn't deliver to North Korea (KP) yet" } };
      return { json: { ...products, country: code, region: code === 'GB' ? 'UK' : code === 'US' ? 'US' : 'elsewhere' } };
    }
    if (path === 'quote') return { json: shop.quote() };
    if (path === 'orders') return { status: 201, json: shop.order() };
    const open = shop.status === 'awaiting_payment';
    return { json: shop.order({ paid: shop.status === 'paid', ...(open ? {} : { payment: undefined }) }) };
  }
  return shop;
}

/** Runs the program in a stand-in terminal. `until(text)` waits for words to appear after the last ones it found, and
 *  `type` and `press` are the person. `screen()` is everything printed so far, without the colour codes. */
export function sit(shop, argv = [], { columns = 80, rows = 60, env = {}, tty = true, speed = 0 } = {}) {
  const stdin = Object.assign(new PassThrough(), { isTTY: tty, setRawMode(on) { this.raw = on; } });
  const stdout = Object.assign(new PassThrough(), { isTTY: tty, columns, rows });
  const stderr = new PassThrough();
  let raw = '';
  let errors = '';
  let read = 0;
  let stop;
  let look = () => {};
  stdout.on('data', (d) => { raw += d; look(); });
  stderr.on('data', (d) => { errors += d; });
  // eslint-disable-next-line no-control-regex
  const screen = () => raw.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
  const ended = main(argv, {
    stdin, stdout, stderr, env: { BUY_A_HAT_SHOP: shop.base, TERM: 'xterm', ...env }, fetch, pause: 5, speed, onSignal: (s) => { stop = s; },
  });
  const KEYS = { enter: '\r', down: '\u001b[B', up: '\u001b[A', back: '\u007f', ctrlC: '\u0003' };
  const seat = {
    ended, screen, stdin, stdout, raw: () => raw, errors: () => errors, stop: () => stop(),
    async until(text) {
      const found = () => screen().replace(/\s+/g, ' ').indexOf(text, read);
      if (found() < 0) await new Promise((resolve, reject) => {
        const limit = setTimeout(() => reject(new Error(`never said "${text}":\n${screen().slice(-1500)}`)), 15_000);
        look = () => { if (found() >= 0) { clearTimeout(limit); look = () => {}; resolve(); } };
        ended.then(() => { clearTimeout(limit); look(); if (found() < 0) reject(new Error(`ended before saying "${text}":\n${screen().slice(-1500)}`)); });
      });
      read = found() + text.length;
    },
    press(...keys) { for (const k of keys) stdin.write(KEYS[k]); },
    type(text) { stdin.write(`${text}\r`); },
    /** From the door to the exact price, or to whatever else is said then: a navy 21M cap to London. */
    async toPrice(then) {
      await seat.until('Design'); stdin.write('21M'); await seat.until('search: 21M'); seat.press('enter');
      await seat.until('On'); seat.press('enter');
      await seat.until('Colour'); await seat.until('arrows'); stdin.write(KEYS.down); stdin.write(KEYS.down); seat.press('enter');
      await seat.until('How many'); seat.press('enter');
      await seat.until('Next'); await seat.until('arrows'); seat.press('enter');
      await seat.toAddress(then);
    },
    async toAddress(then = 'Type yes to order') {
      await seat.until('Deliver to'); await seat.until('arrows'); seat.press('enter');
      await seat.until('Name:');
      for (const line of ['Satoshi Nakamoto', '1 Example Street', '', 'London', 'SW1A 1AA', '', '']) seat.type(line);
      await seat.until(then);
    },
  };
  return seat;
}
