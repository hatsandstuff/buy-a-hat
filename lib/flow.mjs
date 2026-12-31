// Buying a hat, from "what is there?" to "paid". One rule runs through it: nobody is ever led into paying twice. Once an
// invoice has been on the screen, no new order is offered until the person has said their wallet sent nothing.
import { COUNTRIES, countryName, fieldsFor } from './address.mjs';
import { designs, lineOf } from './catalogue.mjs';
import { qr } from './qr.mjs';
import { BACK } from './ui.mjs';
import { clock, money, sats, WORDS } from './words.mjs';

const MOST_THINGS = 10;
const MOST_OF_ONE = 10;
const POLL_MS = 4000;
const POLL_LOST_MS = 10_000;
/** How long to keep asking after the invoice has run out, for a payment made in its last seconds. */
const GRACE_MS = 120_000;
const DONE = ['paid', 'in_fulfillment', 'shipped', 'delivered'];
export const EXIT = { ok: 0, failed: 1, usage: 2, unknown: 3, unpaid: 4, review: 5, stopped: 130 };

export class Visit {
  constructor({ ui, shop }) {
    this.ui = ui;
    this.shop = shop;
    this.basket = [];
    this.address = {};
    /** What Ctrl-C has to be truthful about: 'looking', 'placing', 'waiting' or 'over'. */
    this.stage = 'looking';
    /** What came of an order made earlier in this visit: 'unpaid' (its invoice was seen, and ran out) or 'unseen' (it may
     *  exist, but its invoice never got here). */
    this.earlier = '';
    this.order = null;
    /** Whether the first question has been answered. */
    this.arrived = false;
  }

  // ---- Finding something

  async run(country) {
    const { ui } = this;
    // The list is fetched while he is on, so nobody waits for him and then for that.
    const coming = this.shop.products(country);
    coming.catch(() => {}); // said in load()
    await ui.wizard();
    ui.signal.throwIfAborted();
    ui.heading(WORDS.shop);
    ui.say(WORDS.hello);
    ui.say(WORDS.till);
    ui.say(WORDS.looking, 'dim');
    await this.load(country, coming);
    for (;;) {
      if (!this.basket.length) {
        if (!(await this.add())) return this.goodbye();
        continue;
      }
      const what = await this.next();
      if (what === 'leave') return this.goodbye();
      if (what === 'add') await this.add();
      if (what === 'remove') await this.remove();
      if (what === 'address') {
        const ended = await this.checkout();
        if (ended !== BACK) return ended;
      }
    }
  }
  goodbye() { this.sayNothingOrdered(); return this.earlier ? EXIT.unpaid : EXIT.ok; }
  sayNothingOrdered() {
    this.ui.say(this.earlier === 'unseen' ? WORDS.unseenOrder : this.earlier ? WORDS.stoppedNoMore : WORDS.stoppedNothing);
  }

  async load(country = '', coming = this.shop.products(country)) {
    const { ui } = this;
    ui.busy(WORDS.fetching);
    let answer;
    try { answer = await coming; } finally { ui.tickerDone(); }
    this.region = answer.region;
    this.country = answer.country ?? '';
    this.designs = designs(answer.products);
    ui.line();
    ui.say(this.country ? WORDS.pricesFor(countryName(this.country)) : WORDS.pricesBefore, 'dim');
  }

  /** Design, thing, style, colour, ink, size, number. Going back skips the questions that had only one answer. */
  async add() {
    const { ui } = this;
    if (this.basket.length >= MOST_THINGS) { ui.say(WORDS.full); return false; }
    const pick = {};
    const steps = [
      () => this.pickDesign(pick), () => this.pickThing(pick), () => this.pickStyle(pick), () => this.pickColour(pick),
      () => this.pickInk(pick), () => this.pickSize(pick), () => this.pickCustom(pick), () => this.pickQuantity(pick),
    ];
    const asked = [];
    for (let i = 0; i < steps.length;) {
      const said = await steps[i]();
      if (said === BACK) {
        if (!asked.length) return false;
        i = asked.pop();
      } else {
        if (said !== 'only one') asked.push(i);
        i++;
      }
    }
    this.basket.push(pick);
    return true;
  }
  /** Asks only when there is a choice. */
  async pick(title, options) {
    const { ui } = this;
    const open = options.filter((o) => !o.off);
    if (options.length === 1 && open.length === 1) return { value: open[0].value, said: 'only one' };
    if (!open.length) { ui.say(WORDS.outOfStock(title)); return { said: BACK }; }
    const value = await ui.select({ title, options });
    return value === BACK ? { said: BACK } : { value };
  }

  async pickDesign(pick) {
    for (;;) {
      const chosen = await this.ui.select({
        title: WORDS.pickDesign, find: true, early: !this.arrived,
        options: [
          ...this.designs.map((d) => ({ value: d, label: d.printed ? `${d.name}, ${WORDS.printed}` : d.name, note: d.line })),
          { value: 'country', label: WORDS.otherCountry, note: this.country ? countryName(this.country) : '' },
        ],
      });
      this.arrived = true;
      if (chosen === BACK) return BACK;
      if (chosen !== 'country') { pick.design = chosen; return undefined; }
      const country = await this.pickCountry();
      if (country !== BACK) await this.moveTo(country);
    }
  }
  async pickThing(pick) {
    const items = [...new Map(pick.design.things.map((t) => [t.item, t])).values()];
    const { value, said } = await this.pick(WORDS.pickThing, items.map((t) => ({
      value: t, label: t.item, note: t.estimate ? WORDS.priced(t.estimate) : WORDS.unpriced,
    })));
    pick.thing = value;
    return said;
  }
  async pickStyle(pick) {
    const styles = pick.design.things.filter((t) => t.item === pick.thing.item);
    const { value, said } = await this.pick(WORDS.pickStyle, styles.map((t) => ({ value: t, label: t.style ?? t.name })));
    if (value) pick.thing = value;
    return said;
  }
  async pickColour(pick) {
    const { colours, stock, pictures } = pick.thing;
    const notes = { out_of_stock: WORDS.outNote, some_sizes_out: WORDS.someOut };
    const { value, said } = await this.pick(pick.thing.type === 'candle' ? WORDS.pickScent : WORDS.pickColour, colours.map((c) => ({
      value: c, label: c.replaceAll('-', ' '), note: notes[stock[c]], off: stock[c] === 'out_of_stock',
    })));
    pick.colour = value;
    const picture = value && (this.shop.own(pictures[value]) ?? this.shop.own(pick.thing.url));
    if (picture) this.ui.say(WORDS.look(picture), 'dim');
    return said;
  }
  async pickInk(pick) {
    if (!pick.thing.inks?.length) return 'only one';
    const { value, said } = await this.pick(WORDS.pickInk, pick.thing.inks.map((k) => ({ value: k.code, label: k.name })));
    pick.ink = value;
    return said;
  }
  async pickSize(pick) {
    if (!pick.thing.sizes.length) return 'only one';
    const { value, said } = await this.pick(WORDS.pickSize, pick.thing.sizes.map((s) => ({ value: s, label: s })));
    pick.size = value;
    return said;
  }
  async pickCustom(pick) {
    const { custom } = pick.thing;
    if (!custom) return 'only one';
    this.ui.say(WORDS.customNote(custom), 'dim');
    const n = await this.number(WORDS.customNumber(custom), custom.min ?? 0, custom.max ?? Number.MAX_SAFE_INTEGER, WORDS.customBad);
    pick.custom = n;
    return n === BACK ? BACK : undefined;
  }
  async pickQuantity(pick) {
    pick.quantity = await this.number(WORDS.howMany, 1, MOST_OF_ONE, WORDS.quantityBad, '1');
    return pick.quantity === BACK ? BACK : undefined;
  }
  async number(label, least, most, wrong, start = '') {
    for (;;) {
      const typed = await this.ui.ask({ label, start });
      if (typed === BACK) return BACK;
      const n = /^\d[\d, ]*$/.test(typed) ? Number(typed.replace(/[, ]/g, '')) : NaN;
      if (Number.isSafeInteger(n) && n >= least && n <= most) return n;
      this.ui.say(wrong);
    }
  }

  // ---- The basket

  describe({ design, thing, colour, ink, size, custom, quantity }) {
    const name = [design.name, thing.style, custom === undefined ? '' : String(custom)].filter(Boolean).join(' ');
    const rest = [colour.replaceAll('-', ' '), thing.printed && ink ? `${ink} print` : '', size].filter(Boolean).join(', ');
    return `${quantity} x ${name}, ${thing.item.toLowerCase()}, ${rest}`;
  }
  async next() {
    const { ui } = this;
    ui.heading(WORDS.basket);
    for (const p of this.basket) ui.say(`  ${this.describe(p)}`);
    ui.line();
    return ui.select({
      title: WORDS.next, back: false,
      options: [
        { value: 'address', label: WORDS.toAddress }, { value: 'add', label: WORDS.addMore },
        { value: 'remove', label: WORDS.takeOut }, { value: 'leave', label: WORDS.leave },
      ],
    });
  }
  async remove() {
    const gone = await this.ui.select({ title: WORDS.whichOut, options: this.basket.map((p) => ({ value: p, label: this.describe(p) })) });
    if (gone !== BACK) this.basket = this.basket.filter((p) => p !== gone);
  }

  // ---- The address

  async pickCountry() {
    return this.ui.select({
      title: WORDS.country, find: true,
      options: [
        ...(this.country ? [{ value: this.country, label: WORDS.countryNow(countryName(this.country)) }] : []),
        ...COUNTRIES.filter((c) => c.code !== this.country).map((c) => ({ value: c.code, label: c.name, note: c.code })),
      ],
    });
  }
  /** False when the shop doesn't go there. */
  async moveTo(country) {
    if (country === this.country) return true;
    try { await this.load(country); return true; } catch (err) {
      if (err.kind !== 'refused') throw err;
      this.ui.say(WORDS.shopSays(err.message));
      return false;
    }
  }
  async askField({ key, label, optional }) {
    const { ui } = this;
    if (key === 'email') ui.say(WORDS.emailWhy, 'dim');
    if (key === 'gift_message') ui.say(WORDS.giftWhy, 'dim');
    for (;;) {
      const typed = await ui.ask({ label: optional ? WORDS.optional(label) : label, start: this.address[key] ?? '' });
      if (typed === BACK) return BACK;
      if (typed || optional) { this.address[key] = typed; return typed; }
      ui.say(WORDS.needed);
    }
  }
  /** Every question for the country, one after another. */
  async askAddress() {
    const { ui } = this;
    ui.line();
    ui.say(WORDS.addressFirst(this.shop.host));
    ui.line();
    let country;
    do {
      country = await this.pickCountry();
      if (country === BACK) return BACK;
    } while (!(await this.moveTo(country)));
    this.address.country = country;
    const fields = fieldsFor(this.address.country);
    for (let i = 0; i < fields.length;) {
      const typed = await this.askField(fields[i]);
      i += typed === BACK ? -1 : 1;
      if (i < 0) return BACK;
    }
    this.addressed = true;
    return undefined;
  }
  /** One thing at a time, for putting an address right: the shop's reason is in words, so the person picks the line. */
  async fixAddress() {
    for (;;) {
      const fields = fieldsFor(this.address.country);
      const key = await this.ui.select({
        title: WORDS.whichField, back: false,
        options: [
          { value: 'done', label: WORDS.addressDone },
          ...fields.map((f) => ({ value: f, label: f.label, note: this.address[f.key] || '' })),
          { value: 'country', label: WORDS.country, note: countryName(this.address.country) },
        ],
      });
      if (key === 'done') return;
      if (key !== 'country') await this.askField(key);
      else if ((await this.askAddress()) !== BACK) return;
    }
  }

  // ---- The price, and yes

  /** The whole of the paying part. BACK: to the basket, with nothing ordered. */
  async checkout() {
    const { ui } = this;
    if (!this.addressed && (await this.askAddress()) === BACK) return BACK;
    let before = null;
    for (;;) {
      const quote = await this.price();
      if (quote === BACK) return BACK;
      if (quote === 'leave') return this.goodbye();
      this.showPrice(quote);
      if (before) ui.say(before === quote.total_sats ? WORDS.same : WORDS.changed(before, quote.total_sats));
      before = quote.total_sats;

      ui.forget();
      const yes = await ui.ask({ label: WORDS.sayYes });
      if (yes === BACK || yes.toLowerCase() !== 'yes') {
        ui.say(WORDS.notYes);
        const what = await this.fixOr([]);
        if (what === 'leave') return this.goodbye();
        if (what === 'things') return BACK;
        before = null;
        continue;
      }
      if (this.shop.now() >= Date.parse(quote.order_by)) { ui.say(WORDS.ranOut); continue; }

      const ended = await this.place(quote);
      if (ended === 'fresh') { before = quote.total_sats; continue; }
      if (ended !== 'stay') return ended;
      const what = await this.fixOr([{ value: 'again', label: WORDS.again }]);
      if (what === 'leave') return this.goodbye() || EXIT.failed;
      if (what === 'things') return BACK;
    }
  }
  /** What to do when a price wasn't wanted or couldn't be had. The address is put right here; the rest is the caller's. */
  async fixOr(first) {
    const what = await this.ui.select({
      title: WORDS.next, back: false,
      options: [
        ...first, { value: 'address', label: WORDS.fixAddress }, { value: 'things', label: WORDS.fixThings },
        { value: 'leave', label: WORDS.leave },
      ],
    });
    if (what === 'address') await this.fixAddress();
    return what;
  }

  /** The exact price, BACK or 'leave'. A refusal is shown in the shop's own words, then the person chooses what to change. */
  async price() {
    const { ui, shop } = this;
    for (;;) {
      ui.busy(WORDS.asking);
      try {
        const { gift_message, ...ship_to } = Object.fromEntries(Object.entries(this.address).filter(([, v]) => v));
        return await shop.quote({ items: this.basket.map(lineOf), ship_to, gift_message });
      } catch (err) {
        ui.tickerDone();
        this.explain(err);
        const again = { value: 'again', label: WORDS.again };
        const what = await this.fixOr(err.kind === 'refused' && err.status !== 429 ? [] : [again]);
        if (what === 'things') return BACK;
        if (what === 'leave') return what;
      } finally { ui.tickerDone(); }
    }
  }
  explain(err) {
    const { ui, shop } = this;
    if (err.kind === 'refused') ui.say(WORDS.shopSays(err.message.replace(/^ship_to: /, '')));
    else if (err.kind === 'strange') ui.say(WORDS.strange);
    else if (err.kind === 'unreachable') {
      ui.say(WORDS.unreachable(shop.host));
      if (err.message) ui.say(WORDS.shopSays(err.message));
    } else throw err;
  }

  showPrice(quote) {
    const { ui, shop } = this;
    const sum = quote.breakdown;
    const off = [...(sum.item_offers ?? []), ...(sum.offer ? [sum.offer] : []), ...(sum.bitcoin ? [sum.bitcoin] : [])];
    ui.heading(WORDS.priceTitle);
    for (const i of quote.items) ui.say(`  ${i.quantity} x ${i.name}`);
    for (const i of quote.items) if (shop.own(i.picture)) ui.say(`  ${WORDS.look(i.picture)}`, 'dim');
    ui.line();
    ui.rows([
      [WORDS.things, money(sum.items_gbp)],
      [WORDS.delivery, money(sum.delivery_gbp)],
      ...off.map((o) => [o.label, `-${money(o.discount_gbp)}`]),
      [WORDS.total, `${money(sum.total_gbp)} = ${sats(quote.total_sats)}`, 'bold'],
    ]);
    ui.line();
    const a = this.address;
    ui.say(WORDS.to([a.name, a.line1, a.line2, a.city, a.state, a.postcode, countryName(a.country)].filter(Boolean).join(', ')));
    if (a.email) ui.say(WORDS.emailTo(a.email));
    if (a.gift_message) ui.say(WORDS.giftSays(a.gift_message));
    if (Array.isArray(quote.delivery_working_days)) ui.say(WORDS.days(quote.delivery_working_days));
    if (this.region === 'elsewhere') ui.say(WORDS.duty);
    ui.say(WORDS.terms(shop.base), 'dim');
    ui.say(WORDS.held(Date.parse(quote.order_by) - shop.now()), 'dim');
    ui.line();
  }

  /** The order, after a yes. 'fresh': the price had run out, so ask again. 'stay': there is nothing to pay, so the person
   *  may change something and ask for a price again. */
  async place(quote) {
    const { ui, shop } = this;
    ui.busy(WORDS.placing);
    this.stage = 'placing';
    let order;
    try {
      order = await shop.place(quote.quote_id, quote.total_sats);
    } catch (err) {
      ui.tickerDone();
      if (ui.signal.aborted || !err.kind) throw err;
      this.stage = 'looking';
      if (!err.ordered) {
        if (err.status === 410) { ui.say(WORDS.ranOut); return 'fresh'; }
        this.explain(err);
        return 'stay';
      }
      this.earlier = 'unseen';
      ui.say(err.status === 409 ? WORDS.lostOrder : WORDS.unseenOrder);
      return 'stay';
    }
    ui.tickerDone();
    this.placed = true;
    return this.pay(order, quote.total_sats);
  }

  // ---- Paying

  async pay(order, agreed) {
    const { ui } = this;
    this.order = order;
    this.stage = 'waiting';
    ui.heading(WORDS.order(order.id));
    if (order.wrong) return this.wrong(order);
    if (order.payment) {
      this.showInvoice(order.payment, agreed);
    } else if (order.status === 'awaiting_payment') {
      ui.say(WORDS.noInvoice);
      ui.copyable(order.link.page);
    }
    return this.watch(order);
  }

  wrong(order) {
    this.stage = 'over';
    this.ui.say(order.wrong === 'amount' ? WORDS.wrongAmount : WORDS.wrongInvoice);
    return EXIT.unknown;
  }

  showInvoice(payment, agreed) {
    const { ui, shop } = this;
    if (!shop.real) ui.say(WORDS.testShop(shop.host), 'orange');
    ui.say(WORDS.pay(payment.sats), 'bold');
    if (agreed && payment.sats !== agreed) ui.say(WORDS.differs(payment.sats - agreed), 'dim');
    ui.line();
    ui.say(payment.invoice ? WORDS.invoiceBelow : WORDS.payPageOnly);
    ui.copyable(payment.invoice ?? payment.page);
    ui.line();
    ui.say(WORDS.keep);
    ui.copyable(this.order.link.page);
    if (!payment.invoice) return;
    // The very text the shop's own QR code holds.
    this.code = qr('lightning:', payment.invoice.toUpperCase());
    this.showCode();
  }
  /** Last on the screen, so that it is what's in view. */
  showCode(flipped = false) {
    const { ui } = this;
    ui.line();
    const drawn = ui.qr(this.code, flipped);
    if (drawn === 'too narrow') ui.say(WORDS.narrow);
    if (drawn === 'too short') ui.say(WORDS.short);
    if (drawn && drawn !== 'too narrow' && !ui.colour) ui.say(WORDS.flip);
  }

  /** Asks the shop every few seconds until there is something to say for certain. */
  async watch(order) {
    const { ui, shop } = this;
    const deadline = order.payment?.expiresAt ?? shop.now() + 15 * 60_000;
    let said = '';
    const once = (words) => { if (said !== words) { ui.tickerDone(); ui.say(words); said = words; } };
    let nextAsk = 0;
    let lost = false;
    let ranOut = false;
    let now = order;
    for (let first = true; ; first = false) {
      if (!first && shop.now() >= nextAsk) {
        try {
          now = await shop.status(order.link);
          if (lost) { lost = false; once(WORDS.back); }
        } catch (err) {
          if (!err.kind) throw err;
          lost = true;
          once(WORDS.lost);
        }
        nextAsk = shop.now() + (lost ? POLL_LOST_MS : POLL_MS);
      }
      if (!first && (now.paid || DONE.includes(now.status))) {
        ui.tickerDone();
        ui.line();
        await ui.wizard({ short: true });
      }
      const ended = this.settled(now);
      if (ended !== undefined) return ended;

      const leftMs = deadline - shop.now();
      if (now.status === 'payment_detected') { if (!lost) once(WORDS.detected); }
      else if (leftMs <= 0) {
        if (!ranOut) { ranOut = true; once(WORDS.invoiceOut); }
        if (leftMs < -GRACE_MS) return this.noWord();
      } else if (first) {
        ui.say(WORDS.waitingUntil(clock(Date.now() + leftMs)));
      } else if (!lost) ui.ticker(WORDS.waiting(leftMs));
      if (this.code && !ui.colour && ui.pressed('f')) {
        this.flipped = !this.flipped;
        ui.tickerDone();
        this.showCode(this.flipped);
      }
      await shop.rest(1000);
    }
  }
  noWord() {
    this.stage = 'over';
    this.ui.say(WORDS.quiet(this.shop.base));
    this.ui.copyable(this.order.link.page);
    return EXIT.unknown;
  }

  /** The end of it, if this is one: an exit code, or a promise of what the person does next. */
  settled(order) {
    const { ui, shop } = this;
    const over = (code, ...lines) => {
      this.stage = 'over';
      ui.tickerDone();
      for (const l of lines) ui.say(l);
      return code;
    };
    if (order.paid || DONE.includes(order.status)) {
      over(EXIT.ok);
      ui.line();
      ui.say(WORDS.paid, 'green');
      ui.say(WORDS.made);
      ui.copyable(this.order.link.page);
      if (this.address.country) ui.say(this.address.email ? WORDS.madeEmail : WORDS.madeNoEmail);
      return EXIT.ok;
    }
    switch (order.status) {
      case 'payment_review': {
        over(EXIT.review, this.placed && !this.order.payment ? WORDS.reviewUnseen : WORDS.review);
        ui.copyable(this.order.link.page);
        return EXIT.review;
      }
      case 'expired': case 'payment_failed':
        over(EXIT.unpaid, order.status === 'expired' ? WORDS.expired : WORDS.failed, WORDS.ifSent(shop.base));
        return this.afterwards();
      case 'cancelled': return over(EXIT.unpaid, WORDS.cancelled, WORDS.ifSent(shop.base));
      case 'refunded': return over(EXIT.unpaid, WORDS.refunded);
      default: return undefined;
    }
  }
  /** Ran out: a fresh price only for someone whose wallet sent nothing. The safe answer is the first one. */
  async afterwards() {
    const { ui } = this;
    ui.copyable(this.order.link.page);
    if (!this.basket.length) return EXIT.unpaid;
    ui.line();
    const said = await ui.select({
      title: WORDS.didItSend, back: false,
      options: [
        { value: 'paid', label: WORDS.walletPaid }, { value: 'not', label: WORDS.walletNot }, { value: 'leave', label: WORDS.leave },
      ],
    });
    if (said === 'not') { this.stage = 'looking'; this.earlier = 'unpaid'; return 'fresh'; }
    if (said === 'paid') ui.say(WORDS.ifSent(this.shop.base));
    return EXIT.unpaid;
  }

  // ---- An order made before

  async follow(link) {
    const { ui, shop } = this;
    const order = await shop.status(link);
    this.order = order;
    ui.heading(WORDS.order(order.id ?? link.id));
    if (order.tracking) {
      ui.say(WORDS.statuses[order.status] ?? order.status);
      ui.say(WORDS.tracking(order.tracking.url));
      return EXIT.ok;
    }
    if (order.wrong) return this.wrong(order);
    if (order.status === 'awaiting_payment' && order.payment) {
      this.stage = 'waiting';
      this.showInvoice(order.payment, order.owed);
      return this.watch(order);
    }
    if (order.status === 'payment_detected') { this.stage = 'waiting'; return this.watch(order); }
    ui.say(WORDS.statuses[order.status] ?? order.status);
    return EXIT.ok;
  }

  // ---- Ctrl-C

  stopped() {
    const { ui, shop } = this;
    ui.tickerDone();
    ui.line();
    if (this.stage === 'looking') this.sayNothingOrdered();
    else if (this.stage === 'placing') ui.say(WORDS.unseenOrder);
    else if (this.stage === 'waiting') {
      const until = this.order.payment?.expiresAt;
      ui.say(until > shop.now() ? WORDS.stoppedWaiting(clock(until - shop.behind)) : WORDS.stoppedAfter);
      ui.copyable(this.order.link.page);
      ui.say(WORDS.lookAgain);
    }
    return EXIT.stopped;
  }
}
