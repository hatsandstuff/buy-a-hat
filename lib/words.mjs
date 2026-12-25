// Everything the program says, in one place.

// The wizard. `ink` marks the colour of the character above it: b blue, o orange, w bold.
export const WIZARD = [
  { art: String.raw`          __`, ink: '          bb' },
  { art: String.raw`         /  '.             \ | /`, ink: '         b  bb             w w w' },
  { art: String.raw`        /     )          -- (*) --`, ink: '        b     b          ww ooo ww' },
  { art: String.raw`       /   *   \           / | \ `, ink: '       b   o   b           w o w ' },
  { art: String.raw`      /         \            |`, ink: '      b         b            o' },
  { art: String.raw`  .__/___________\__.        |`, ink: '  bbbbbbbbbbbbbbbbbbb        o' },
  { art: String.raw`      ( -     - )            |`, ink: '      w w     w w            o' },
  { art: String.raw`      /\   ..  /\_________   |`, ink: '      bb   ww  bbbbbbbbbbw   o' },
  { art: String.raw`     /  \|||||/  _________)==#`, ink: '     b  bwwwwwb  bbbbbbbbwbwwo' },
  { art: String.raw`    /    \|||/  /            |`, ink: '    b    bwwwb  b            o' },
  { art: String.raw`   /      \|/   \            |`, ink: '   b      bwb   b            o' },
  { art: String.raw`  /______________\           |`, ink: '  bbbbbbbbbbbbbbbb           o' },
];

const count = new Intl.NumberFormat('en-GB');
const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export const sats = (n) => `${count.format(n)} sats`;
export const money = (gbp) => pounds.format(gbp);
const several = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const left = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const WORDS = {
  // Finding something
  shop: 'Hats & Stuff',
  hello: 'Bitcoin hats and stuff, made to order. You pay in sats, over Lightning.',
  till: 'The wizard minds the till. He has never seen a bank card.',
  looking: 'Looking needs no address and no wallet. Ctrl-C leaves at any time.',
  fetching: 'Fetching the hats...',
  testShop: (at) => `This is a test shop at ${at}, not hatsandstuff.com. Don't pay its invoices.`,
  pricesFor: (place) => `Prices are for one, with delivery (${place}).`,
  pricesBefore: 'Prices are for one, before delivery. Pick your country to see them with delivery.',
  pickDesign: 'Design',
  pickThing: 'On',
  pickStyle: 'Style',
  pickColour: 'Colour',
  pickScent: 'Scent',
  pickInk: 'Print colour',
  pickSize: 'Size',
  howMany: 'How many',
  otherCountry: 'Change country',
  country: 'Deliver to',
  countryNow: (name) => `${name}, as now`,
  printed: 'printed',
  stitched: 'stitched',
  priced: (e) => `about ${money(e.gbp)}, ${sats(e.sats)}`,
  unpriced: 'price at checkout',
  outNote: 'out of stock',
  someOut: "some sizes are out, and the shop doesn't say which here",
  outOfStock: (what) => `${what} is out of stock.`,
  look: (url) => `See it: ${url}`,
  customNumber: (c) => `${c.field === 'block' ? 'Block number' : c.field === 'price_usd' ? 'Price in dollars' : 'Number'}`,
  customNote: (c) => `The number stitched on it: ${c.note}.${Number.isFinite(c.min) && Number.isFinite(c.max)
    ? ` From ${count.format(c.min)} to ${count.format(c.max)}.` : ''}`,
  customBad: 'A whole number, please, in that range.',
  quantityBad: 'A whole number from 1 to 10, please.',

  // The basket
  basket: 'Your things',
  next: 'Next',
  toAddress: 'Give an address and get the exact price',
  addMore: 'Add something else',
  takeOut: 'Take something out',
  whichOut: 'Take out',
  leave: 'Leave',
  full: 'Ten different things is the most one order can have.',

  // The address
  addressFirst: (host) => `The postage depends on the address, so the shop has to see it. It goes to ${host} and nowhere else, and this program doesn't save it.`,
  optional: (label) => `${label} (optional)`,
  emailWhy: "With an email, the shop sends your confirmation and tracking there, and no marketing. Without one it can't write to you at all, so you'd need to keep the order's link.",
  giftWhy: 'Printed on the packing slip.',
  needed: 'This one is needed.',
  asking: 'Asking for the exact price...',
  fixAddress: 'Change the address',
  whichField: 'Change',
  addressDone: 'Done, get the price',
  fixThings: 'Change the things',
  again: 'Try again',

  // The price
  priceTitle: 'The exact price',
  things: 'Things',
  delivery: 'Delivery',
  total: 'Total',
  to: (a) => `To ${a}`,
  emailTo: (a) => `Email: ${a}`,
  giftSays: (a) => `Gift message: ${a}`,
  days: ([a, b]) => `Usually ${a} to ${b} working days from payment to door.`,
  duty: 'Your country may charge import tax when it arrives.',
  terms: (base) => `Made to order. Terms and returns: ${base}/terms and ${base}/returns`,
  held: (ms) => `This price holds for ${left(ms)} more.`,
  sayYes: 'Type yes to order',
  notYes: 'Not ordered, then.',
  ranOut: 'That price ran out before the order was made. Getting a fresh one.',
  same: 'The price is the same as before.',
  changed: (before, now) => `The price has changed, from ${sats(before)} to ${sats(now)}.`,
  placing: 'Making the order...',

  // Paying
  order: (id) => `Order ${id}`,
  pay: (n) => `Pay ${sats(n)} from any Lightning wallet.`,
  differs: (n) => `That is ${several(Math.abs(n), 'sat')} ${n > 0 ? 'more' : 'less'} than the price, because the invoice is priced in pounds.`,
  narrow: "This window is too narrow for the QR code. The invoice above is the same thing, and the order's page lets you pay too.",
  short: "Can't see the whole code? Make the window taller or the text smaller.",
  invoiceBelow: 'Copy this invoice, or scan the code:',
  payPageOnly: "The shop didn't send the invoice itself, only its pay page:",
  flip: "If your phone won't read it, press f to swap light and dark.",
  keep: 'Your order, if you need it again:',
  waiting: (ms) => `Waiting for the payment. ${left(ms)} left.`,
  waitingUntil: (until) => `The invoice runs out at ${until}. This window will say when it's paid.`,
  lost: "Can't reach the shop just now. Still trying. If you've paid, don't pay again: your payment doesn't depend on this window.",
  back: 'Back in touch with the shop.',
  detected: "The payment is on its way. Don't pay again.",
  invoiceOut: "The invoice has run out, so don't pay it now. Checking whether a payment got in first.",
  paid: 'Paid. The wizard puts the kettle on.',
  made: "Now it gets made. The order's page shows how it's getting on, with tracking once it's posted:",
  madeEmail: "The shop will email you too.",
  madeNoEmail: "You gave no email, so keep that link. It's the only way to follow the order.",

  // When it doesn't go to plan
  review: "The shop has the order but needs a person to check the payment, which can happen when one arrives late. Don't pay again.",
  reviewUnseen: "The shop couldn't confirm the invoice for this order, so there is nothing to pay. Don't pay anything for it.",
  expired: "The invoice ran out, and the shop hasn't seen a payment.",
  failed: "The payment didn't go through, and the shop hasn't received it.",
  cancelled: 'The order was cancelled.',
  refunded: 'The order was refunded.',
  ifSent: (base) => `If your wallet says it paid, don't pay again. Tell the shop, with the order number: ${base}/contact`,
  quiet: (base) => `Still no word either way. If your wallet says it paid, don't pay again: look at the order's page, or ask at ${base}/contact`,
  didItSend: 'What does your wallet say',
  walletPaid: 'It paid, or it might have',
  walletNot: 'It sent nothing: get me a fresh price',
  unseenOrder: "An order may have been made, but its invoice never got here, so there is nothing for you to pay. An order nobody pays runs out by itself.",
  lostOrder: "The order was made, but its invoice never got here, and the shop only hands it out once. There is nothing for you to pay. An order nobody pays runs out by itself.",
  wrongAmount: "The shop's invoice isn't for the price you agreed to, so it isn't shown here. Don't pay anything for this order. It runs out by itself.",
  wrongInvoice: "The shop's invoice can't be read, so it isn't shown here. Don't pay anything for this order. It runs out by itself.",
  noInvoice: "The order was made but there is no invoice for it yet. Its page will show one if it comes:",
  stoppedNothing: 'Nothing was ordered. Mind the step.',
  stoppedNoMore: 'Nothing more was ordered.',
  stoppedWaiting: (until) => `Stopped watching. The order still stands, and its invoice can be paid until ${until}. If you've paid, don't pay again.`,
  stoppedAfter: "Stopped watching. If you've paid, don't pay again.",
  lookAgain: 'To look again, run the same command with the word status on the end.',
  unreachable: (host) => `Can't reach ${host} just now.`,
  strange: "The shop answered with something this program doesn't understand. There may be a newer version.",
  shopSays: (what) => `The shop says: ${what}`,

  // Orders already made
  whichOrder: "Paste the order's link",
  notALink: "That isn't an order link from the shop.",
  statuses: {
    awaiting_payment: 'Waiting for payment.', payment_detected: "The payment is on its way. Don't pay again.",
    payment_review: 'A person at the shop is checking the payment.', paid: 'Paid.', in_fulfillment: 'Being made.', shipped: 'Posted.',
    delivered: 'Delivered.', expired: 'Ran out, unpaid.', payment_failed: 'The payment failed.', cancelled: 'Cancelled.', refunded: 'Refunded.',
  },
  tracking: (url) => `Tracking: ${url}`,

  // Menus
  typeToFind: 'type to search',
  find: 'search',
  noMatch: 'Nothing by that name. The wizard looked.',
  position: (at, all) => `${at} of ${all}`,
  keys: 'arrows and Enter',
  keysBack: 'arrows and Enter, Esc goes back',
  number: 'Number',
  numberOrBack: 'Number, or < to go back',
  notOnTheList: 'Not a number on the list.',

  // Scripts
  needsPerson: 'Ordering this way needs a person at a keyboard. For scripts, see --help.',
  badFlag: (what) => `${what}\nSee --help.`,
  noCommand: (what) => `There is no "${what}" command.`,
  badShop: "The shop's address can't be changed, except to a test shop on your own machine.",
  needsJson: 'Send the order as JSON on standard input: {"items":[...],"ship_to":{...}}',
  noCards: 'This program doesn\'t take gift cards. The shop\'s website does.',
  needsQuote: 'Say which price: node buy.mjs order <quote_id> --confirmed-sats <total>',
  needsConfirmed: "A person has to agree to the price first. Pass the exact total they said yes to: --confirmed-sats <total_sats>",
  nothingFound: 'Nothing matches that.',
};

export const HELP = `Buy a hat from your terminal, and pay over Lightning.

  node buy.mjs                 look around, and buy something if you like
  node buy.mjs list [words]    what there is, such as: list wizard hoodie
  node buy.mjs status          how an order is doing (asks for its link)

For scripts and agents. A person agrees to the price before anything is ordered:

  node buy.mjs quote           reads the order as JSON on standard input, prints the exact price
  node buy.mjs order <quote_id> --confirmed-sats <total>
                               makes the order, prints the Lightning invoice
  node buy.mjs status --wait   reads the order's link on standard input, waits until it's paid or not

  --country <code>          prices for a country, such as GB, US or JP (list, and looking around)
  --json                    answers as JSON
  --plain                   no colour, no pictures, no moving about: menus become numbered lists
  --help, --version

With npx, put npx github:hatsandstuff/buy-a-hat where it says node buy.mjs.

Private things (an address, an order's link) are typed in or read from standard input. They are never taken as part
of the command, where your shell would remember them.
`;
