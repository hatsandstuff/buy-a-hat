// The same shop for scripts and agents, in steps that can't run into each other: `quote` can't order, and `order` needs
// the exact total a person agreed to.
import { countryName } from './address.mjs';
import { designs, lineOf } from './catalogue.mjs';
import { clean } from './clean.mjs';
import { EXIT } from './flow.mjs';
import { money, sats, WORDS } from './words.mjs';

const POLL_MS = 4000;
const GRACE_MS = 120_000;
const LARGEST_INPUT = 100_000;
const STILL_OPEN = ['awaiting_payment', 'payment_detected'];
const PAID = ['paid', 'in_fulfillment', 'shipped', 'delivered'];

/** A command that can't go ahead: what to say, and the exit code. */
export class Refusal extends Error {
  constructor(message, exit = EXIT.usage, details = {}) {
    super(message);
    Object.assign(this, { exit, details });
  }
}

export async function readInput(stdin) {
  let text = '';
  for await (const part of stdin) {
    text += part;
    if (text.length > LARGEST_INPUT) throw new Refusal(WORDS.needsJson);
  }
  return text.trim();
}

/** What there is: { data, lines }. */
export async function list(shop, words, country) {
  const answer = await shop.products(country);
  const wanted = words.join(' ').toLowerCase().split(/\s+/).filter(Boolean);
  const found = designs(answer.products).flatMap((d) => d.things
    .map((t) => ({ d, t }))
    .filter(({ t }) => {
      const text = `${d.name} ${d.line} ${t.style ?? ''} ${t.item} ${t.type} ${t.product} ${t.printed ? WORDS.printed : WORDS.stitched}`.toLowerCase();
      return wanted.every((w) => text.includes(w));
    }));
  const lines = [answer.country ? WORDS.pricesFor(countryName(answer.country)) : WORDS.pricesBefore];
  let heading = '';
  for (const { d, t } of found) {
    const title = `${d.name}${d.printed ? `, ${WORDS.printed}` : ''}: ${d.line}`;
    if (title !== heading) lines.push('', title);
    heading = title;
    const sizes = t.sizes.length ? `; ${t.sizes.join(' ')}` : '';
    lines.push(`  ${t.item}${t.style ? `, ${t.style}` : ''}: ${t.estimate ? WORDS.priced(t.estimate) : WORDS.unpriced}; ${t.colours.join(', ')}${sizes}`);
  }
  if (!found.length) lines.push(WORDS.nothingFound);
  return {
    data: {
      country: answer.country ?? null, region: answer.region, note: answer.note,
      things: found.map(({ d, t }) => ({
        name: d.name, about: d.line, style: t.style, on: t.item, made: t.printed ? WORDS.printed : WORDS.stitched,
        // Ready to put in "items": change the colour, size, number and quantity to what was asked for.
        item: lineOf({
          thing: t, colour: t.colours[0], size: t.sizes[0], ink: t.inks?.[0]?.code, custom: t.custom?.example, quantity: 1,
        }),
        colours: t.colours, sizes: t.sizes.length ? t.sizes : undefined, print_colours: t.inks?.map((k) => k.code),
        custom: t.custom, stock: t.stock, estimate: t.estimate ?? null, url: shop.own(t.url),
      })),
    },
    lines,
  };
}

/** The exact price of the order on standard input. Nothing is ordered. */
export async function quote(shop, text) {
  let order;
  try { order = JSON.parse(text); } catch { throw new Refusal(WORDS.needsJson); }
  if (!Array.isArray(order?.items) || typeof order.ship_to !== 'object' || order.ship_to === null) throw new Refusal(WORDS.needsJson);
  if ('gift_cards' in order || 'gift_card' in order || 'magic_words' in order) throw new Refusal(WORDS.noCards);
  const q = await shop.quote(order);
  const sum = q.breakdown;
  return {
    // The shop's `next` tells a program to call the API itself; this one's next step is `order`.
    data: { ...q, next: `Show a person the items, the address and the total, and ask. If they say yes: node buy.mjs order ${q.quote_id} --confirmed-sats ${q.total_sats}` },
    lines: [
      ...q.items.map((i) => `${i.quantity} x ${i.name}`),
      `${WORDS.things}: ${money(sum.items_gbp)}`, `${WORDS.delivery}: ${money(sum.delivery_gbp)}`,
      ...[...(sum.item_offers ?? []), ...(sum.offer ? [sum.offer] : []), ...(sum.bitcoin ? [sum.bitcoin] : [])].map((o) => `${o.label}: -${money(o.discount_gbp)}`),
      `${WORDS.total}: ${money(sum.total_gbp)} = ${sats(q.total_sats)}`,
      `quote_id: ${q.quote_id}`, `order_by: ${q.order_by}`,
    ],
  };
}

const orderData = (o) => ({
  order_id: o.id, status: o.status, paid: o.paid, total_sats: o.sats, order_page: o.link.page,
  payment: o.payment && {
    amount_sats: o.payment.sats, lightning_invoice: o.payment.invoice, pay_page: o.payment.page,
    expires_at: o.payment.expiresAt && new Date(o.payment.expiresAt).toISOString(),
  },
  tracking: o.tracking,
});

export async function order(shop, quoteId, confirmed) {
  if (!quoteId || !/^[\w-]{1,64}$/.test(quoteId)) throw new Refusal(WORDS.needsQuote);
  if (!/^[1-9]\d{0,9}$/.test(confirmed ?? '')) throw new Refusal(WORDS.needsConfirmed);
  const o = await shop.place(quoteId, Number(confirmed));
  if (o.wrong) {
    throw new Refusal(o.wrong === 'amount' ? WORDS.wrongAmount : WORDS.wrongInvoice, EXIT.unknown, { order_id: o.id, order_page: o.link.page, total_sats: o.sats });
  }
  const p = o.payment;
  return {
    data: orderData(o),
    exit: o.status === 'payment_review' ? EXIT.review : EXIT.ok,
    lines: [
      WORDS.order(o.id), WORDS.statuses[o.status] ?? o.status,
      ...(p ? [WORDS.pay(p.sats), ...(p.invoice ? [p.invoice] : []), ...(p.page ? [p.page] : [])] : [WORDS.noInvoice]),
      WORDS.keep, o.link.page,
    ],
  };
}

/** Where an order has got to; `wait`: not until it is paid, or can't be. */
export async function status(shop, text, wait) {
  const link = shop.link(clean(text));
  if (!link) throw new Refusal(WORDS.notALink);
  let o = await shop.status(link);
  const deadline = (o.payment?.expiresAt ?? shop.now()) + GRACE_MS;
  while (wait && STILL_OPEN.includes(o.status) && (o.status === 'payment_detected' || shop.now() < deadline)) {
    await shop.rest(POLL_MS);
    // A lost connection says nothing about the payment: keep asking until the invoice has run out.
    o = await shop.status(link).catch((err) => {
      if (err.kind !== 'unreachable' && err.status !== 429) throw err;
      if (shop.now() >= deadline) throw err;
      return o;
    });
  }
  const exit = o.paid || PAID.includes(o.status) ? EXIT.ok : o.status === 'payment_review' ? EXIT.review
    : !STILL_OPEN.includes(o.status) ? EXIT.unpaid : wait ? EXIT.unknown : EXIT.ok;
  const tracking = o.tracking?.url ? [WORDS.tracking(o.tracking.url)] : [];
  return { data: orderData(o), exit, lines: [WORDS.order(o.id ?? link.id), WORDS.statuses[o.status] ?? o.status, ...tracking, o.link.page] };
}
