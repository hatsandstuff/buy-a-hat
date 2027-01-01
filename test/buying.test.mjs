// The conversation, from the door to the end of it, with everything that can go wrong on the way. The rule under test in
// most of these: one yes makes at most one order, and nobody is led into paying twice.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invoice, sit, standIn, TOKEN, TOTAL } from './shop.mjs';

const orders = (shop) => shop.asked.filter((a) => a.path === 'orders');

test("every pound taken off is on its own line, the one for paying in bitcoin too", async (t) => {
  const shop = await standIn(t), usual = shop.quote;
  shop.quote = () => usual({ breakdown: {
    items_gbp: 100, delivery_gbp: 5, offer: { label: '10% off when you spend £100', discount_gbp: 10.5 },
    bitcoin: { label: '11% off for paying in bitcoin', discount_gbp: 10.5 }, total_gbp: 84, total_sats: TOTAL,
  } });
  const seat = sit(shop);
  await seat.toPrice();
  assert.match(seat.screen(), /spend £100 +-£10\.50\s+11% off for paying in bitcoin +-£10\.50\s+Total +£84\.00/);
});

test('a hat, from looking to paid', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  assert.match(seat.screen(), /Total +£30\.50 = 80,000 sats/);
  assert.equal(orders(shop).length, 0, 'nothing is ordered before the yes');
  assert.deepEqual(shop.asked.find((a) => a.path === 'quote').body, {
    items: [{ product: 'supply-dad-cap', colour: 'navy', quantity: 1 }],
    ship_to: { country: 'GB', name: 'Satoshi Nakamoto', line1: '1 Example Street', city: 'London', postcode: 'SW1A 1AA' },
  });
  seat.type('yes');
  await seat.until('Pay 80,006 sats');
  await seat.until('6 sats more than the price');
  await seat.until('Waiting for the payment');
  assert.ok(seat.screen().includes(shop.invoice), 'the invoice is on one line, to copy');
  shop.status = 'paid';
  await seat.until('Paid.');
  await seat.until(`/order/HS-TEST01?t=${TOKEN}`);
  await seat.until('You gave no email');
  assert.equal(await seat.ended, 0);
  assert.deepEqual(orders(shop).map((a) => a.body), [{ quote_id: 'q_1' }]);
  assert.equal(seat.stdin.raw, false, 'the terminal is put back as it was');
  assert.match(shop.asked[0].agent, /^buy-a-hat\//);
});

test('two things in one order: a cap with a number of your own, and a hoodie in a size', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.until('Design'); seat.stdin.write('custom'); await seat.until('search: custom'); seat.press('enter');
  await seat.until('Style'); await seat.until('arrows'); seat.press('down', 'enter');
  await seat.until('Colour'); await seat.until('arrows'); seat.press('enter');
  await seat.until('Block number:'); seat.type('99999999999');
  await seat.until('in that range'); seat.press('back'); seat.type('840,000');
  await seat.until('How many'); seat.press('back'); seat.type('2');
  await seat.until('Add something else'); seat.press('down', 'enter');
  await seat.until('Design'); seat.stdin.write('wizard'); await seat.until('search: wizard'); seat.press('enter');
  await seat.until('Colour'); await seat.until('arrows'); seat.press('enter');
  await seat.until('Size'); await seat.until('arrows'); seat.press('down', 'enter');
  await seat.until('How many'); seat.press('enter');
  await seat.until('get the exact price'); seat.press('enter');
  await seat.toAddress();
  assert.deepEqual(shop.asked.find((a) => a.path === 'quote').body.items, [
    { product: 'tc-pick-dad-cap', colour: 'black', design: 'tc-pick-race', block: 840000, quantity: 2 },
    { product: 'heavyweight-hoodie', colour: 'black', design: 'wizard', size: 'M', quantity: 1 },
  ]);
  seat.press('ctrlC');
  await seat.ended;
});

test('anything but yes orders nothing', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('y');
  await seat.until('Not ordered');
  await seat.until('Leave');
  seat.press('up', 'enter');
  assert.equal(await seat.ended, 0);
  assert.equal(orders(shop).length, 0);
});

test('keys pressed while the price was on its way are not a yes', async (t) => {
  const shop = await standIn(t);
  let arrive;
  shop.on.quote = () => new Promise((resolve) => { arrive = () => resolve(undefined); });
  const seat = sit(shop);
  await seat.toPrice('Asking for the exact price');
  seat.type('yes');
  await new Promise((r) => { setTimeout(r, 50); });
  arrive();
  await seat.until('Type yes to order');
  await new Promise((r) => { setTimeout(r, 100); });
  assert.equal(orders(shop).length, 0);
  seat.press('ctrlC');
  assert.equal(await seat.ended, 130);
});

test('Ctrl-C before the order: nothing was ordered', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.press('ctrlC');
  await seat.until('Nothing was ordered');
  assert.equal(await seat.ended, 130);
  assert.equal(orders(shop).length, 0);
});

test('Ctrl-C while the order is being made: says it may exist, and that there is nothing to pay', async (t) => {
  const shop = await standIn(t);
  shop.on.orders = () => new Promise(() => {});
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Making the order');
  await new Promise((r) => { setTimeout(r, 50); });
  seat.press('ctrlC');
  await seat.until('An order may have been made');
  assert.equal(await seat.ended, 130);
  assert.equal(orders(shop).length, 1);
});

test('Ctrl-C while waiting: the order stands, its link is shown, and no second payment', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Waiting for the payment');
  seat.stop(); // as a kill would
  await seat.until("If you've paid, don't pay again");
  await seat.until(`/order/HS-TEST01?t=${TOKEN}`);
  assert.equal(await seat.ended, 130);
});

test('a price that ran out while being read is asked for again, and needs a new yes', async (t) => {
  const shop = await standIn(t);
  shop.on.quote = (n) => (n === 1 ? { json: shop.quote({ order_by: new Date(Date.now() - 1000).toISOString() }) }
    : { json: shop.quote({ total_sats: 81_000 }) });
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('That price ran out');
  await seat.until('from 80,000 sats to 81,000 sats');
  await seat.until('Type yes to order');
  assert.equal(orders(shop).length, 0);
  seat.press('ctrlC');
  await seat.ended;
});

test('the shop saying the price has run out is the same', async (t) => {
  const shop = await standIn(t);
  shop.on.orders = (n) => (n === 1 ? { status: 410, json: { error: 'This price has expired.' } } : undefined);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('That price ran out');
  await seat.until('The price is the same');
  await seat.until('Type yes to order');
  assert.equal(orders(shop).length, 1);
  seat.type('yes');
  await seat.until('Waiting for the payment');
  assert.deepEqual(orders(shop).map((a) => a.body.quote_id), ['q_1', 'q_2']);
  seat.press('ctrlC');
  await seat.ended;
});

for (const [name, lost] of [['hung up', 'drop'], ['a 502 page', { status: 502, json: '<html>' }]]) {
  test(`the answer to the order lost (${name}), before the shop saw it: the same price is sent once more`, async (t) => {
    const shop = await standIn(t);
    shop.on.orders = (n) => (n === 1 ? lost : undefined);
    const seat = sit(shop);
    await seat.toPrice();
    seat.type('yes');
    await seat.until('Pay 80,006 sats');
    assert.deepEqual(orders(shop).map((a) => a.body.quote_id), ['q_1', 'q_1']);
    seat.press('ctrlC');
    await seat.ended;
  });
}

test('the answer lost after the shop made the order: said plainly, with nothing to pay', async (t) => {
  const shop = await standIn(t);
  shop.on.orders = (n) => (n === 1 ? 'drop' : { status: 409, json: { error: 'quote_id: this price has already been placed as an order.' } });
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('The order was made, but its invoice never got here');
  await seat.until('Leave');
  assert.equal(orders(shop).length, 2);
  assert.doesNotMatch(seat.screen(), /lnbcrt/);
  seat.press('ctrlC');
  await seat.until('An order may have been made');
  await seat.ended;
});

test('the shop gone for good: two tries at one price, never a new one by itself', async (t) => {
  const shop = await standIn(t);
  shop.on.orders = () => 'drop';
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('An order may have been made');
  await seat.until('Leave');
  assert.deepEqual(orders(shop).map((a) => a.body.quote_id), ['q_1', 'q_1']);
  assert.equal(shop.count('quote'), 1);
  seat.press('up', 'enter');
  assert.equal(await seat.ended, 4);
});

test('an invoice for another amount is never shown', async (t) => {
  for (const wrong of [
    { payment: { amount_sats: TOTAL, lightning_invoice: invoice(TOTAL * 2) } }, { total_sats: TOTAL + 5000 },
    { gift_cards: { left_to_pay_sats: TOTAL * 2 }, payment: { amount_sats: TOTAL * 2, lightning_invoice: invoice(TOTAL * 2) } },
    { gift_cards: { left_to_pay_sats: 900 }, payment: { amount_sats: 900, lightning_invoice: invoice(900) } },
    { payment: { amount_sats: TOTAL, lightning_invoice: invoice(null) } }, { payment: { amount_sats: TOTAL, lightning_invoice: 'lnbcrt1nonsense' } },
  ]) {
    const shop = await standIn(t);
    shop.on.orders = () => ({ status: 201, json: shop.order(wrong) });
    const seat = sit(shop);
    await seat.toPrice();
    seat.type('yes');
    await seat.until("Don't pay anything for this order");
    assert.equal(await seat.ended, 3);
    assert.doesNotMatch(seat.screen(), /lnbcrt/);
  }
});

test('the connection lost while waiting: says so once, keeps asking, and finds it paid', async (t) => {
  const shop = await standIn(t);
  shop.on.status = (n) => (n === 1 ? 'drop' : undefined);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until("Can't reach the shop just now");
  shop.status = 'paid';
  await seat.until('Paid.');
  assert.equal(await seat.ended, 0);
});

test('ran out unpaid: a fresh price only for someone whose wallet sent nothing', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Waiting for the payment');
  shop.status = 'expired';
  await seat.until("the shop hasn't seen a payment");
  await seat.until("don't pay again");
  await seat.until('It paid, or it might have');
  await seat.until('Leave');
  assert.equal(shop.count('quote'), 1);
  seat.press('down', 'enter');
  await seat.until('Type yes to order');
  assert.equal(shop.count('quote'), 2);
  assert.equal(orders(shop).length, 1);
  seat.press('ctrlC');
  await seat.until('Nothing more was ordered');
  await seat.ended;
});

test('ran out, but the wallet may have paid: stops there', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Waiting for the payment');
  shop.status = 'expired';
  await seat.until('Leave');
  seat.press('enter');
  assert.equal(await seat.ended, 4);
  assert.equal(orders(shop).length, 1);
});

test('the invoice runs out before the shop says so: no longer to be paid, still watched', async (t) => {
  const shop = await standIn(t);
  shop.seconds = 2;
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until("The invoice has run out, so don't pay it now");
  shop.status = 'paid';
  await seat.until('Paid.');
  assert.equal(await seat.ended, 0);
});

test('paid late or oddly: a person checks it, and it is not to be paid again', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Waiting for the payment');
  shop.status = 'payment_detected';
  await seat.until("on its way. Don't pay again");
  shop.status = 'payment_review';
  await seat.until('needs a person to check the payment');
  assert.equal(await seat.ended, 5);
});

test('a refusal is in the words of the shop, and the address can be put right', async (t) => {
  const shop = await standIn(t);
  shop.on.quote = (n) => (n === 1 ? { status: 400, json: { error: 'ship_to: Please enter a valid UK postcode.' } } : undefined);
  const seat = sit(shop);
  await seat.toPrice('The shop says: Please enter a valid UK postcode.');
  await seat.until('Leave'); seat.press('enter');
  await seat.until('Gift message'); seat.press('down', 'down', 'down', 'down', 'down', 'enter');
  await seat.until('Postcode: SW1A 1AA'); seat.type('');
  await seat.until('Done, get the price'); seat.press('enter');
  await seat.until('Type yes to order');
  assert.equal(shop.count('quote'), 2);
  seat.press('ctrlC');
  await seat.ended;
});

test('a country the shop does not go to is refused before any address is asked for', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.until('Design'); seat.stdin.write('21M'); await seat.until('search: 21M'); seat.press('enter');
  await seat.until('On'); seat.press('enter');
  await seat.until('Colour'); await seat.until('arrows'); seat.press('enter');
  await seat.until('How many'); seat.press('enter');
  await seat.until('get the exact price'); seat.press('enter');
  await seat.until('Deliver to'); seat.stdin.write('north korea'); await seat.until('search: north korea'); seat.press('enter');
  await seat.until("doesn't deliver to North Korea");
  await seat.until('Deliver to');
  assert.doesNotMatch(seat.screen(), /Name:/);
  seat.press('ctrlC');
  await seat.ended;
});

test('what the shop sends can never drive the terminal', async (t) => {
  const shop = await standIn(t);
  const nasty = '\u001b[2J\u001b]0;gotcha\u0007\u009b31m\u202Eevil\u2066\r\nPay me instead';
  shop.on.quote = () => ({ json: shop.quote({ items: [{ name: nasty, quantity: 1 }] }) });
  shop.on.orders = () => ({ status: 400, json: { error: nasty } });
  const seat = sit(shop, [], { env: { NO_COLOR: '1' } });
  await seat.toPrice();
  seat.type('yes');
  await seat.until('The shop says:');
  seat.press('ctrlC');
  await seat.ended;
  assert.doesNotMatch(seat.raw(), /\u001b\[2J|\u001b\]|\u0007|[\u0080-\u009f\u202e\u2066]/);
  assert.doesNotMatch(seat.screen(), /^Pay me instead/m);
});

test('NO_COLOR: no colour codes at all; f swaps the QR code over', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop, [], { env: { NO_COLOR: '1' } });
  await seat.toPrice();
  seat.type('yes');
  await seat.until('press f to swap');
  await seat.until('Waiting for the payment');
  seat.stdin.write('f');
  await seat.until('press f to swap');
  seat.press('ctrlC');
  await seat.ended;
  assert.doesNotMatch(seat.raw(), /\u001b\[[0-9;]*m/);
});

test('narrow terminals: no line wider than the window but the links and the invoice, and no broken QR code', async (t) => {
  for (const columns of [24, 40, 58]) {
    const shop = await standIn(t);
    const seat = sit(shop, [], { columns, rows: 20 });
    await seat.toPrice();
    seat.type('yes');
    await seat.until('The invoice runs out at');
    seat.press('ctrlC');
    await seat.ended;
    const wide = seat.screen().split(/[\r\n]+/).filter((l) => l.length > columns && !/http|lnbcrt/.test(l));
    assert.deepEqual(wide, [], `at ${columns} columns`);
    if (columns < 58) assert.doesNotMatch(seat.screen(), /[▀▄█]/);
  }
});

test('status: an order from before, its invoice shown again only if it asks for what is owed', async (t) => {
  for (const [over, says, code] of [
    [{}, 'Pay 80,006 sats', 130], [{ total_sats: 90_000, gift_cards: { left_to_pay_sats: TOTAL } }, 'Pay 80,006 sats', 130],
    [{ total_sats: 40_000 }, "Don't pay anything for this order", 3], [{ status: 'shipped', payment: undefined }, 'Posted.', 0],
  ]) {
    const shop = await standIn(t);
    shop.on.status = () => ({ json: shop.order(over) });
    const seat = sit(shop, ['status']);
    await seat.until("Paste the order's link"); seat.type(`${shop.base}/order/HS-TEST01?t=${TOKEN}`);
    await seat.until(says);
    if (code === 130) await seat.until('6 sats more than the price');
    if (code === 130) { await seat.until('Waiting for the payment'); seat.press('ctrlC'); }
    assert.equal(await seat.ended, code);
    assert.equal(orders(shop).length, 0);
  }
});

test('--plain: numbered lists, no cursor codes, no drawings, all the way to paid', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop, ['--plain']);
  await seat.until('Number, or < to go back:'); seat.stdin.write('1\n');
  await seat.until('Number, or < to go back:'); seat.stdin.write('1\n');
  await seat.until('Number, or < to go back:'); seat.stdin.write('nine\n');
  await seat.until('Not a number on the list'); seat.stdin.write('3\n');
  await seat.until('How many (1):'); seat.stdin.write('2\n');
  await seat.until('Number:'); seat.stdin.write('1\n');
  await seat.until('Deliver to'); await seat.until('Number, or < to go back:'); seat.stdin.write('1\n');
  await seat.until('Name:');
  for (const l of ['Satoshi Nakamoto', '1 Example Street', '', 'London', 'SW1A 1AA', '', '']) seat.stdin.write(`${l}\n`);
  await seat.until('Type yes to order'); seat.stdin.write('yes\n');
  await seat.until('Copy this invoice');
  shop.status = 'paid';
  await seat.until('Paid.');
  assert.equal(await seat.ended, 0);
  assert.doesNotMatch(seat.raw(), /\u001b|[▀▄█]/);
  assert.equal(shop.asked.find((a) => a.path === 'quote').body.items[0].quantity, 2);
});

test('ordering needs a person at a keyboard: a pipe full of yes is turned away', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop, [], { tty: false });
  assert.equal(await seat.ended, 2);
  assert.equal(shop.asked.length, 0);
  assert.match(seat.errors(), /needs a person/);
});

// ---- The wizard on his way in

const ALL_OF_HIM = /\\_v_\//g;

test('the wizard moves in a window with room for him, and the cursor is put back', async (t) => {
  const seat = sit(await standIn(t));
  await seat.until('Design');
  assert.ok(seat.screen().match(ALL_OF_HIM).length > 5, 'drawn over and over');
  assert.match(seat.raw(), /\u001b\[33m/, 'the first sixteen colours, for a terminal that says no more');
  assert.doesNotMatch(seat.raw().split('Hats & Stuff')[0], /38;5/);
  seat.press('ctrlC');
  await seat.ended;
  assert.ok(seat.raw().lastIndexOf('\u001b[?25h') > seat.raw().lastIndexOf('\u001b[?25l'));
});

test('no wizard in a window too small, and no colour or moving about where it was not asked for', async (t) => {
  const shop = await standIn(t);
  for (const size of [{ columns: 40 }, { rows: 18 }]) {
    const seat = sit(shop, [], size);
    await seat.until('Design');
    assert.doesNotMatch(seat.screen(), ALL_OF_HIM);
    seat.press('ctrlC'); await seat.ended;
  }
  const bare = sit(shop, [], { env: { NO_COLOR: '1' } });
  await bare.until('Design');
  assert.match(bare.screen(), ALL_OF_HIM);
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(bare.raw(), /\u001b\[[0-9;]*m/);
  bare.press('ctrlC'); await bare.ended;
  for (const [argv, env] of [[['--plain'], {}], [[], { TERM: 'dumb' }]]) {
    const plain = sit(shop, argv, { env });
    await plain.until('Design');
    assert.ok(!plain.raw().includes('\u001b'));
    assert.doesNotMatch(plain.screen(), ALL_OF_HIM);
    plain.stop(); await plain.ended;
  }
});

test('typing while he is on: straight to the menu, with the letters kept and Enter not', async (t) => {
  const seat = sit(await standIn(t), [], { speed: 100 }); // minutes of him, unless the keys cut it short
  await new Promise((r) => { setTimeout(r, 20); });
  seat.stdin.write('\r');
  seat.stdin.write('wizard');
  await seat.until('search: wizard');
  seat.press('ctrlC');
  assert.equal(await seat.ended, 130);
});

test('Ctrl-C while he is on: nothing was ordered, and the cursor comes back', async (t) => {
  const seat = sit(await standIn(t), [], { speed: 100 });
  await new Promise((r) => { setTimeout(r, 20); });
  seat.press('ctrlC');
  await seat.until('Nothing was ordered');
  assert.equal(await seat.ended, 130);
  assert.ok(seat.raw().lastIndexOf('\u001b[?25h') > seat.raw().lastIndexOf('\u001b[?25l'));
  assert.equal(seat.stdin.raw, false);
});

test('one strike when the payment lands, and Ctrl-C during it still says it is paid', async (t) => {
  const shop = await standIn(t);
  const seat = sit(shop);
  await seat.toPrice();
  seat.type('yes');
  await seat.until('Waiting for the payment');
  const before = seat.screen().match(ALL_OF_HIM).length;
  shop.status = 'paid';
  await seat.until('Paid.');
  assert.ok(seat.screen().match(ALL_OF_HIM).length > before);
  assert.equal(await seat.ended, 0);

  shop.status = 'awaiting_payment';
  const slow = sit(shop, [], { speed: 100 });
  slow.stdin.write('2');
  await slow.until('search: 2'); slow.press('back');
  await slow.toPrice();
  slow.type('yes');
  await slow.until('Waiting for the payment');
  shop.status = 'paid';
  await slow.until('\\_v_/');
  slow.press('ctrlC');
  await slow.until('Paid.');
  await slow.until(`/order/HS-TEST01?t=${TOKEN}`);
  assert.equal(await slow.ended, 0);
});
