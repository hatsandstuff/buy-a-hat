// The commands for scripts and agents.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sit, standIn, TOKEN, TOTAL } from './shop.mjs';

async function run(shop, argv, input = '') {
  const seat = sit(shop, argv, { tty: false });
  seat.stdin.end(input);
  const code = await seat.ended;
  const text = seat.screen();
  return { code, text, errors: seat.errors(), json: argv.includes('--json') && text ? JSON.parse(text) : undefined };
}
const ORDER = { items: [{ product: 'supply-dad-cap', colour: 'navy', quantity: 1 }], ship_to: { name: 'Satoshi Nakamoto', country: 'GB' } };

test('list finds things by any words, each with a line ready to order', async (t) => {
  const shop = await standIn(t);
  const { json, code } = await run(shop, ['list', 'wizard', 'hoodie', '--json', '--country', 'GB']);
  assert.equal(code, 0);
  assert.deepEqual(json.things.map((x) => x.item), [
    { product: 'heavyweight-hoodie', colour: 'black', design: 'wizard', size: 'S', quantity: 1 },
  ]);
  const custom = (await run(shop, ['list', 'custom', 'block', '--json'])).json.things;
  assert.equal(custom[0].item.block, 840000);
  const candle = (await run(shop, ['list', 'candle', '--json'])).json.things;
  assert.equal(candle[0].item.made, 'printed');
  assert.match((await run(shop, ['list', 'top', 'hat', 'monocle'])).text, /Nothing matches/);
});

test('quote prints the price and orders nothing', async (t) => {
  const shop = await standIn(t);
  const { json, code } = await run(shop, ['quote', '--json'], JSON.stringify(ORDER));
  assert.equal(code, 0);
  assert.equal(json.total_sats, TOTAL);
  assert.match(json.next, /ask\. If they say yes: node buy\.mjs order q_1 --confirmed-sats 80000/);
  assert.equal(shop.count('orders'), 0);
});

test('quote refuses what it does not understand, before the shop hears of it', async (t) => {
  const shop = await standIn(t);
  for (const input of ['', 'hat please', '{}', '[]', JSON.stringify({ ...ORDER, gift_cards: ['seven words'] })]) {
    assert.equal((await run(shop, ['quote', '--json'], input)).code, 2);
  }
  assert.equal(shop.asked.length, 0);
});

test('order needs the total a person agreed to', async (t) => {
  const shop = await standIn(t);
  for (const argv of [['order'], ['order', 'q_1'], ['order', 'q_1', '--confirmed-sats', 'yes'], ['order', 'q_1', '--confirmed-sats', '0']]) {
    assert.equal((await run(shop, argv)).code, 2, argv.join(' '));
  }
  assert.equal(shop.count('orders'), 0);
  const { json, code } = await run(shop, ['order', 'q_1', '--confirmed-sats', String(TOTAL), '--json']);
  assert.equal(code, 0);
  assert.equal(json.payment.amount_sats, TOTAL + 6);
  assert.equal(json.payment.lightning_invoice, shop.invoice);
  assert.equal(shop.count('orders'), 1);
});

test('another total than the one agreed: no invoice', async (t) => {
  const shop = await standIn(t);
  const { json, code, text } = await run(shop, ['order', 'q_1', '--confirmed-sats', '70000', '--json']);
  assert.equal(code, 3);
  assert.match(json.error, /isn't for the price you agreed to/);
  assert.doesNotMatch(text, /lnbcrt/);
});

test('an order whose answer is lost ends with "may exist, nothing to pay"', async (t) => {
  const shop = await standIn(t);
  shop.on.orders = () => 'drop';
  const { json, code } = await run(shop, ['order', 'q_1', '--confirmed-sats', String(TOTAL), '--json']);
  assert.equal(code, 3);
  assert.match(json.error, /may have been made.*nothing for you to pay/);
  assert.equal(shop.count('orders'), 2);
});

test('status --wait stays until it is settled, whatever the connection does', async (t) => {
  const shop = await standIn(t);
  shop.on.status = (n) => {
    if (n === 2) return 'drop';
    if (n === 3) shop.status = 'paid';
    return undefined;
  };
  const { json, code } = await run(shop, ['status', '--wait', '--json'], `${shop.base}/order/HS-TEST01?t=${TOKEN}\n`);
  assert.equal(code, 0);
  assert.equal(json.paid, true);
});

test('status exit codes: ran out is 4, being checked is 5', async (t) => {
  const shop = await standIn(t);
  for (const [status, code] of [['expired', 4], ['payment_review', 5], ['shipped', 0], ['awaiting_payment', 0]]) {
    shop.status = status;
    assert.equal((await run(shop, ['status', '--json'], `${shop.base}/api/orders/HS-TEST01?t=${TOKEN}`)).code, code, status);
  }
});

test("a link to anywhere else is never followed, and another shop can't be named", async (t) => {
  const shop = await standIn(t);
  for (const link of [`https://example.com/order/HS-TEST01?t=${TOKEN}`, `${shop.base}/order/HS-TEST01`, `${shop.base}/admin?t=${TOKEN}`, 'x']) {
    assert.equal((await run(shop, ['status', '--json'], link)).code, 2);
  }
  assert.equal(shop.asked.length, 0);
  for (const base of ['https://example.com', 'http://hatsandstuff.com', 'http://127.0.0.1.example.com', 'https://hatsandstuff.com@example.com']) {
    assert.equal((await run({ base }, ['list'])).code, 2, base);
  }
});

test('an address or a link on the command line is not an option', async (t) => {
  const shop = await standIn(t);
  assert.equal((await run(shop, ['quote', '--name', 'Satoshi'])).code, 2);
  assert.equal((await run(shop, ['hat'])).code, 2);
  assert.equal(shop.asked.length, 0);
});
