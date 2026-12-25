# Buy a hat from your terminal

```
npx github:hatsandstuff/buy-a-hat
```

A wizard appears. You pick a hat, say where it's going, see the exact price in sats and pounds, and pay a Lightning
invoice drawn in your terminal. Then somebody makes the hat and posts it to you. It is a real hat.

![A wizard in text art, with a searchable list of hat designs under him](media/looking.png)

It's from [Hats & Stuff](https://hatsandstuff.com), a small shop in the UK that only takes bitcoin. You need
[Node](https://nodejs.org) 24 or newer, and nothing else. Looking around needs no address and no wallet, so have a look
even if your head is fully hatted.

When you say yes to the price, the invoice comes as text to copy and a code to scan:

![An exact price for a cap, then an invoice and its QR code, in the terminal](media/paying.png)

Both pictures are of a test shop, so there's nothing there to pay. `media/session.txt` has the whole visit, step by step.

## Read it first, if you like

You're about to pay something you found on the internet, so fair enough. It's plain JavaScript with no dependencies and
no build step, and this is the only place we publish it.

```
git clone https://github.com/hatsandstuff/buy-a-hat
cd buy-a-hat
node buy.mjs
```

Start with `lib/shop.mjs`: it's the only file that uses the network. `lib/words.mjs` is everything the program can say.

## What it does with your things

- **Your money.** It has no wallet and never asks for a key or a password. It shows you an invoice, and you pay it from
  whatever wallet you like.
- **Your address.** You type it in when asked. It goes to the shop, which needs it to work out the postage, and nowhere
  else. The program writes nothing to your disk.
- **The price.** You see all of it, delivery included, and nothing is ordered until you type `yes`.
- **The invoice.** Before showing it, the program reads it and checks it asks for the price you agreed to. The shop's
  invoices are priced in pounds, so they can come out a few sats either way, and it tells you how many. If
  it's more than half a percent out, you won't be shown it at all.
- **What it tells the shop about you.** What you type, and the address you're calling from, as any website sees. It also
  gives its own name and version, the way a browser does.

## When things go wrong

Lightning payments are quick and don't come back, so the program is careful about one thing above all: you should never
pay twice.

- **The price ran out while you were thinking.** It gets a new one, tells you what changed, and asks again.
- **The connection dropped as you said yes.** It sends the same price once more, and the shop never makes two orders from
  one price. If the invoice still doesn't arrive, there's nothing you could have paid, and it says so.
- **The connection dropped while you were paying.** Your payment doesn't go through this program, so it isn't affected.
  It keeps asking the shop until it hears.
- **You pressed Ctrl-C.** It tells you whether there's an order, whether its invoice can still be paid, and the link to it.
- **You paid late.** A person at the shop looks at it. Don't pay again.
- **The invoice ran out.** You're only offered a new one after saying that your wallet sent nothing.

To see how an order is doing, run it with the word `status`. It asks for the order's link.

## Awkward terminals

The QR code is black on white whatever your colours are, and needs a window about 60 columns wide. In a narrower one you
get the invoice as text. `NO_COLOR` is respected; the QR code then assumes a dark window, and `f` swaps it over for a
light one. `--plain` turns off colour, drawings and moving menus, and asks everything as numbered lists, one line at a
time.

## Scripts and agents

```
node buy.mjs list wizard hoodie --json
node buy.mjs quote --json < order.json
node buy.mjs order q_... --confirmed-sats 73083 --json
node buy.mjs status --wait --json < link.txt
```

There's no `--yes`. `order` wants the exact total that a person agreed to, and if the shop's price isn't that, you get no
invoice. [AGENTS.md](AGENTS.md) has the rest on one page. If you'd sooner talk to the shop directly, its ordering API is
open to anyone and needs no key: [hatsandstuff.com/llms.txt](https://hatsandstuff.com/llms.txt).

## What it doesn't do

Gift cards, for now: use the website for those. It also won't show you a picture of the hat, because terminals disagree
about pictures, so it gives you a link to one.

## The code

```
npm test
```

The tests run a stand-in shop on your own machine and lose the connection at every bad moment we could think of. None of
them touch the real shop. If you run a shop of your own to try it against, `BUY_A_HAT_SHOP=http://localhost:3000` points
the program at it. It only accepts addresses on your own computer, so nobody can use it to send people to a fake shop.

This is small and finished, and comes with no promise of support. If it stops working, please
[tell the shop](https://hatsandstuff.com/contact).

The code is MIT licensed, so take what's useful: the QR code (`lib/qr.mjs`) and the invoice reader (`lib/bolt11.mjs`)
each stand on their own. The wizard belongs to Hats & Stuff.
