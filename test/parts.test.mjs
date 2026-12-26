// The small jobs: reading an invoice, drawing a code, cleaning text, sorting the shop's list.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readInvoice } from '../lib/bolt11.mjs';
import { designs } from '../lib/catalogue.mjs';
import { clean, cleanAll } from '../lib/clean.mjs';
import { draw, qr } from '../lib/qr.mjs';
import { shopAddress } from '../lib/shop.mjs';
import { cut, widthOf, wrap } from '../lib/term.mjs';
import { HIGH, NARROW, scenes, WIDE, WIZARD } from '../lib/wizard.mjs';
import { invoice } from './shop.mjs';

// The coffee invoice from the BOLT11 document's examples: 2500 microbitcoin, a minute to pay.
const COFFEE = 'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp';

test('an invoice says what it asks for and when it runs out', () => {
  assert.deepEqual(readInvoice(COFFEE), { network: 'bc', sats: 250_000, expiresAt: (1496314658 + 60) * 1000 });
  assert.deepEqual(readInvoice(COFFEE.toUpperCase()), readInvoice(COFFEE));
  assert.equal(readInvoice(invoice(null)).sats, null);
  // Two more from the same document: one in millionths of a millionth of a bitcoin, one with a route and an address in it.
  assert.deepEqual(readInvoice('lnbc9678785340p1pwmna7lpp5gc3xfm08u9qy06djf8dfflhugl6p7lgza6dsjxq454gxhj9t7a0sd8dgfkx7cmtwd68yetpd5s9xar0wfjn5gpc8qhrsdfq24f5ggrxdaezqsnvda3kkum5wfjkzmfqf3jkgem9wgsyuctwdus9xgrcyqcjcgpzgfskx6eqf9hzqnteypzxz7fzypfhg6trddjhygrcyqezcgpzfysywmm5ypxxjemgw3hxjmn8yptk7untd9hxwg3q2d6xjcmtv4ezq7pqxgsxzmnyyqcjqmt0wfjjq6t5v4khxsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygsxqyjw5qcqp2rzjq0gxwkzc8w6323m55m4jyxcjwmy7stt9hwkwe2qxmy8zpsgg7jcuwz87fcqqeuqqqyqqqqlgqqqqn3qq9q9qrsgqrvgkpnmps664wgkp43l22qsgdw4ve24aca4nymnxddlnp8vh9v2sdxlu5ywdxefsfvm0fq3sesf08uf6q9a2ke0hc9j6z6wlxg5z5kqpu2v9wz'), { network: 'bc', sats: 967_879, expiresAt: 1573073503000 });
  assert.deepEqual(readInvoice('lnbc20m1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqhp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqsfpp3qjmp7lwpagxun9pygexvgpjdc4jdj85fr9yq20q82gphp2nflc7jtzrcazrra7wwgzxqc8u7754cdlpfrmccae92qgzqvzq2ps8pqqqqqqpqqqqq9qqqvpeuqafqxu92d8lr6fvg0r5gv0heeeqgcrqlnm6jhphu9y00rrhy4grqszsvpcgpy9qqqqqqgqqqqq7qqzq9qrsgqdfjcdk6w3ak5pca9hwfwfh63zrrz06wwfya0ydlzpgzxkn5xagsqz7x9j4jwe7yj7vaf2k9lqsdk45kts2fd0fkr28am0u4w95tt2nsq76cqw0'), { network: 'bc', sats: 2_000_000, expiresAt: 1496318258000 });
});
test('one wrong letter anywhere and it is no invoice', () => {
  for (let i = 0; i < COFFEE.length; i += 7) {
    const other = COFFEE[i] === 'q' ? 'p' : 'q';
    assert.equal(readInvoice(COFFEE.slice(0, i) + other + COFFEE.slice(i + 1)), null, `letter ${i}`);
  }
  for (const bad of ['', 'lnbc1', undefined, 42, `${COFFEE} `, COFFEE.slice(0, -1)]) assert.equal(readInvoice(bad), null);
});

const PINNED = [[29, '8c121e72552eeac8'], [53, '6b090b16a6df2cae'], [85, 'f8c556ffa6f9702d']];
test('QR codes are the ones a scanner has read', () => {
  // Drawn as pictures and read back with zbar, at all forty sizes, when this was written. These pin three of them.
  const print = (g) => createHash('sha256').update(g.map((r) => r.join('')).join()).digest('hex').slice(0, 16);
  const code = (n) => qr('lightning:', `LNBC${'QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L'.repeat(200).slice(0, n)}`);
  assert.deepEqual([30, 300, 900].map((n) => [code(n).length, print(code(n))]), PINNED);
  assert.equal(code(4400), null);
});
test('a code comes out the same shape in either shade', () => {
  const grid = qr('lightning:', 'LNBC1');
  const [dark, light] = [draw(grid, { ink: 'dark' }), draw(grid, { ink: 'light' })];
  assert.equal(dark.length, Math.ceil((grid.length + 8) / 2));
  assert.ok(dark.every((l) => l.length === grid.length + 8));
  const swap = { ' ': '█', '█': ' ', '▀': '▄', '▄': '▀' };
  assert.deepEqual(light, dark.map((l) => [...l].map((c) => swap[c]).join('')));
});

test('text from outside keeps its letters and loses its tricks', () => {
  assert.equal(clean('₿ café 帽子'), '₿ café 帽子');
  assert.equal(clean('a\u001b[31mb\u0007\u009bc\u202ed\u200be\nf'), 'a[31mbcde f');
  assert.deepEqual(cleanAll({ 'k\u001b': ['\u001b', 1, null, { a: 'x\u0000' }] }), { k: ['', 1, null, { a: 'x' }] });
});
test('widths', () => {
  assert.equal(widthOf('帽子₿e\u0301'), 6);
  assert.equal(cut('帽子帽子', 5), '帽子…');
  assert.deepEqual(wrap('  one two three', 9), ['  one two', '  three']);
});

test('the same design on a cap and on a hoodie is one design', () => {
  const found = designs(JSON.parse(readFileSync(new URL('products.json', import.meta.url), 'utf8')).products);
  const names = Object.fromEntries(found.map((d) => [d.name, d.things.map((x) => x.item + (x.style ? ` ${x.style}` : ''))]));
  assert.deepEqual(names['21M'], ['Classic dad cap', 'Heavyweight hoodie']);
  assert.deepEqual(names.Wizard, ['Heavyweight hoodie'], 'the hoodie sold on its own is not listed twice');
  assert.deepEqual(names['Custom block cap'], ['Classic dad cap Plain', 'Classic dad cap Race']);
  assert.deepEqual(names['Soy candle'], ['Soy candle']);
  assert.deepEqual(designs(undefined), []);
});

test('the only shops are the shop and your own machine', () => {
  assert.equal(shopAddress(''), 'https://hatsandstuff.com');
  assert.equal(shopAddress('http://localhost:3984/x'), 'http://localhost:3984');
  for (const bad of ['https://example.com', 'http://hatsandstuff.com', 'http://localhost.example.com', 'file:///etc', 'x']) assert.equal(shopAddress(bad), null, bad);
});

test('every line of the wizard has its colours, and he fits in the narrowest window that gets him', () => {
  for (const { art, ink } of WIZARD) {
    assert.equal(art.length, ink.length);
    assert.ok(art.length <= NARROW);
    [...art].forEach((c, i) => assert.equal(c === ' ', ink[i] === ' ', `${art} at ${i}`));
  }
});

test('his lightning: hundreds of storms, none of it over him, none of it out of the picture, and never a strobe', () => {
  let seed = 1;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 400; n++) {
    const short = n % 2 === 1;
    const columns = [NARROW, 50, WIDE, 200][n % 4];
    const all = scenes({ columns, short, random });
    const ms = all.reduce((sum, s) => sum + s.ms, 0);
    assert.ok(short ? ms < 800 : ms > 1500 && ms < 2500, `${ms} ms`);
    for (const { rows } of all) {
      assert.equal(rows.length, HIGH);
      for (const row of rows) assert.equal(row.length, Math.min(columns, WIDE));
    }
    const last = all.at(-1).rows;
    WIZARD.forEach(({ art }, y) => [...art].forEach((c, x) => { if (c !== ' ') assert.equal(last[y][x][0], c); }));
    const bolts = (rows) => rows.flat().filter(([c]) => c !== ' ').length - rows.flat().filter(([, i]) => 'bsd'.includes(i)).length;
    assert.ok(last[4].some(([c], x) => x > 29 && x < 36 && c !== ' '), 'the bolt from the sky reaches the orb');
    assert.ok(bolts(last) > bolts(WIZARD.map(({ art, ink }) => [...art].map((c, i) => [c, ink[i]]))) + 10, 'some of it stays');
    // A flash is a storm going out. Three in a second is the limit.
    const strikes = all.filter((s, i) => i && all[i - 1].rows.flat().filter(([c]) => c !== ' ').length > s.rows.flat().filter(([c]) => c !== ' ').length);
    assert.ok(strikes.length <= 2);
  }
});
