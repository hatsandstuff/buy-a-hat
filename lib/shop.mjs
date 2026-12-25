// The shop's public ordering API, and nothing else. It is described for anyone at https://hatsandstuff.com/llms.txt.
//
// What this file promises the rest of the program:
// - it only ever talks to the shop (or, for testing, to your own machine);
// - every string in an answer is cleaned before anyone sees it;
// - `place` never makes a second order for one agreed price, and never hands over an invoice that isn't for the price you
//   agreed to.
import { cleanAll } from './clean.mjs';
import { readInvoice } from './bolt11.mjs';

export const SHOP = 'https://hatsandstuff.com';
export const NAME = 'buy-a-hat/1.0.0 (+https://github.com/hatsandstuff/buy-a-hat)';
const LARGEST_ANSWER = 8_000_000;
/** The shop says its invoice can differ from the price by up to this, as it is priced in pounds. One sat for rounding. */
const drift = (sats) => Math.floor(sats * 0.005) + 1;

/** `kind`: 'refused' (the shop said no, and why), 'unreachable' (no answer, or not one of the shop's), 'strange' (an
 *  answer we can't read). `ordered`: whether an order may exist all the same. */
export class ShopError extends Error {
  constructor(kind, message, { status = 0, code = '', ordered = false } = {}) {
    super(message);
    Object.assign(this, { kind, status, code, ordered });
  }
}

/** The shop's address: the real one, or your own machine for testing. Anything else would be a way to send people to a
 *  fake shop, so it is refused. */
export function shopAddress(asked) {
  if (!asked) return SHOP;
  const url = URL.parse(asked);
  const mine = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.protocol === 'http:';
  if (!mine && url?.origin !== SHOP) return null;
  return url.origin;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isSats = (v) => Number.isSafeInteger(v) && v > 0;
const time = (v) => (typeof v === 'string' ? Date.parse(v) : NaN);

export class Shop {
  constructor({ base = SHOP, fetch = globalThis.fetch, signal, pause = 2000 } = {}) {
    Object.assign(this, { base, fetch, signal, pause });
    this.host = new URL(base).host;
    this.real = base === SHOP;
    /** How far this computer's clock is behind the shop's, in ms: the shop's times are what count. */
    this.behind = 0;
  }
  now() { return Date.now() + this.behind; }

  async ask(path, { body, seconds = 20 } = {}) {
    const limit = AbortSignal.timeout(seconds * 1000);
    let response;
    let text;
    try {
      response = await this.fetch(new URL(path, this.base), {
        method: body ? 'POST' : 'GET',
        headers: { accept: 'application/json', 'user-agent': NAME, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body && JSON.stringify(body),
        redirect: 'error',
        signal: this.signal ? AbortSignal.any([this.signal, limit]) : limit,
      });
      text = await this.read(response);
    } catch (err) {
      this.signal?.throwIfAborted();
      if (err instanceof ShopError) throw err;
      throw new ShopError('unreachable', '');
    }
    const date = Date.parse(response.headers.get('date') ?? '');
    if (date && !response.headers.get('age')) this.behind = Math.abs(date - Date.now()) > 5000 ? date - Date.now() : 0;

    let answer = null;
    try { answer = cleanAll(JSON.parse(text)); } catch { /* not the API's: handled below */ }
    if (response.ok) {
      if (!isObject(answer)) throw new ShopError('strange', '', { status: response.status });
      return answer;
    }
    if (response.status < 500 && isObject(answer) && typeof answer.error === 'string') {
      throw new ShopError('refused', answer.error, { status: response.status, code: String(answer.code ?? '') });
    }
    // A 5xx, or a page from something in between (a busy notice, a hotel's Wi-Fi).
    const said = isObject(answer) && typeof answer.error === 'string' ? answer.error : '';
    throw new ShopError('unreachable', said, { status: response.status });
  }
  async read(response) {
    const parts = [];
    let size = 0;
    for await (const part of response.body ?? []) {
      size += part.length;
      if (size > LARGEST_ANSWER) throw new ShopError('strange', '');
      parts.push(part);
    }
    return Buffer.concat(parts).toString('utf8');
  }

  /** Everything on sale. No country: the shop goes by where you call from. */
  async products(country = '') {
    const path = `/api/products${country ? `?region=${encodeURIComponent(country)}` : ''}`;
    const answer = await this.ask(path, { seconds: 40 }).catch((err) => {
      if (err.kind !== 'unreachable') throw err;
      return this.ask(path, { seconds: 40 }); // only reading, so once more does no harm
    });
    if (!Array.isArray(answer.products)) throw new ShopError('strange', '');
    return answer;
  }

  /** The exact price. This is when the address leaves your computer. Nothing is ordered. */
  async quote({ items, ship_to, gift_message }) {
    const quote = await this.ask('/api/quote', { body: { items, ship_to, ...(gift_message ? { gift_message } : {}) }, seconds: 45 });
    const sum = quote.breakdown;
    const whole = typeof quote.quote_id === 'string' && quote.quote_id && isSats(quote.total_sats) && Array.isArray(quote.items)
      && time(quote.order_by) && isObject(sum) && typeof sum.total_gbp === 'number';
    if (!whole) throw new ShopError('strange', '');
    return quote;
  }

  /**
   * One agreed price, one order. If the shop's answer is lost, the same price is sent once more: the shop never makes a
   * second order from one price, so the worst that can happen is that it says the first request got through. Then an order
   * exists, but nobody has seen its invoice, so nobody can have paid it.
   * `agreed`: the sats a person said yes to.
   */
  async place(quoteId, agreed) {
    const send = () => this.ask('/api/orders', { body: { quote_id: quoteId }, seconds: 45 });
    let order;
    try {
      order = await send();
    } catch (err) {
      // A 409 to the first request: this price already has an order, made by some earlier run.
      if (err.kind === 'refused') throw Object.assign(err, { ordered: err.status === 409 });
      await this.rest(this.pause);
      try {
        order = await send();
      } catch (again) {
        if (this.signal?.aborted) throw again;
        // A 409 now means the first request got through. Any other plain refusal (its price has run out, say) can't
        // tell us whether it did.
        throw new ShopError(again.kind, again.message, { status: again.status, code: again.code, ordered: true });
      }
    }
    return this.checked(order, agreed);
  }

  /** An order as the rest of the program uses it, its invoice shown to be the right one. */
  checked(order, agreed) {
    const link = this.link(order.status_url);
    if (typeof order.order_id !== 'string' || !link) throw new ShopError('strange', '', { ordered: true });
    const out = { ...this.standing(order), link };
    // Gift cards are never sent from here, so what is owed is the whole price.
    return out.payment && (out.sats !== agreed || out.owed !== agreed) ? { ...out, payment: undefined, wrong: 'amount' } : out;
  }

  /** Where an order has got to. Its invoice is there only if it can be read and asks for what is owed. */
  standing(answer) {
    if (typeof answer.status !== 'string') throw new ShopError('strange', '', { ordered: true });
    const payment = this.payment(answer.payment);
    // An order made on the website may be part paid by gift card.
    const owed = answer.gift_cards?.left_to_pay_sats ?? answer.total_sats;
    const right = payment && isSats(owed) && owed <= answer.total_sats && Math.abs(payment.sats - owed) <= drift(owed);
    return {
      id: answer.order_id,
      status: answer.status,
      paid: answer.paid === true,
      sats: answer.total_sats,
      owed,
      payment: right ? payment : undefined,
      wrong: right || !isObject(answer.payment) ? undefined : payment ? 'amount' : 'invoice',
      tracking: isObject(answer.tracking) ? answer.tracking : undefined,
    };
  }
  /** The invoice, by what it says itself: that, not the shop's word for it, is what a wallet pays. */
  payment(p) {
    if (!isObject(p)) return undefined;
    const page = this.own(p.pay_page);
    if (p.lightning_invoice === undefined) {
      return page && isSats(p.amount_sats) ? { sats: p.amount_sats, page, expiresAt: time(p.expires_at) || undefined } : undefined;
    }
    const invoice = readInvoice(p.lightning_invoice);
    if (!invoice || !invoice.sats || (this.real && invoice.network !== 'bc')) return undefined;
    return {
      sats: invoice.sats, invoice: p.lightning_invoice, page,
      expiresAt: Math.min(invoice.expiresAt, time(p.expires_at) || Infinity),
    };
  }

  async status(link) {
    return { ...this.standing(await this.ask(link.api, { seconds: 15 })), link };
  }

  /** A link to an order, from its page's address or its status address: { id, page, api }, or null. */
  link(text) {
    const url = this.own(text) && new URL(text);
    const id = url && /^\/(?:api\/orders|order)\/([A-Za-z0-9-]{3,40})$/.exec(url.pathname)?.[1];
    const token = url?.searchParams.get('t');
    if (!id || !token || !/^[\w-]{8,200}$/.test(token)) return null;
    return { id, page: `${this.base}/order/${id}?t=${token}`, api: `/api/orders/${id}?t=${token}` };
  }
  /** `text` if it is an address at this shop, else undefined: no other site's link is ever shown or followed. */
  own(text) {
    const url = typeof text === 'string' ? URL.parse(text) : null;
    return url?.origin === this.base ? url.href : undefined;
  }

  /** A pause that Ctrl-C ends at once. */
  rest(ms) {
    return new Promise((resolve, reject) => {
      this.signal?.throwIfAborted();
      const stop = () => { clearTimeout(timer); reject(this.signal.reason); };
      const timer = setTimeout(() => { this.signal?.removeEventListener('abort', stop); resolve(); }, ms);
      this.signal?.addEventListener('abort', stop, { once: true });
    });
  }
}
