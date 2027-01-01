# Buy a hat from your terminal

```
npx github:hatsandstuff/buy-a-hat
```

You pick a hat, say where it's going, and pay a Lightning invoice in your terminal. Then we make the hat and post it to
you. It's a real hat.

![A wizard in text art, with a searchable list of hat designs under him](media/looking.png)

We're [Hats & Stuff](https://hatsandstuff.com). You pay in bitcoin here, and our website takes cards too. You need
[Node](https://nodejs.org) 24 or newer, and git. You can look around without an address or a wallet.

![An exact price for a cap, then an invoice and its QR code, in the terminal](media/paying.png)

Those pictures are from a test shop, so don't pay the invoice.

## Is it safe?

You found it on the internet, so have a read first. It's plain JavaScript with no dependencies, and `lib/shop.mjs` is the
only file that uses the network.

It hasn't got a wallet and never asks for a key or a password. You see the full price with delivery, and nothing is
ordered until you type `yes`. Your address goes to our shop and nowhere else, and nothing is saved on your computer.

If your connection drops or you press Ctrl-C, it tells you whether there's an order and whether you can still pay for it.
If you think you've paid, don't pay again. Run it with the word `status` and paste in your order's link.

## Scripts and AI agents

```
node buy.mjs list wizard hoodie --json
node buy.mjs quote --json < order.json
node buy.mjs order q_... --confirmed-sats 73083 --json
node buy.mjs status --wait --json < link.txt
```

`order` needs the exact total that a person has said yes to. The rest is in [AGENTS.md](AGENTS.md). You can also use the
shop's API directly, it's open and doesn't need a key: [hatsandstuff.com/llms.txt](https://hatsandstuff.com/llms.txt).

## Odds and ends

- `--plain` turns off the colour, the drawings and the menus. `NO_COLOR` works too.
- If your window's too narrow for the QR code you get the invoice as text.
- You can't use gift cards here yet, only on the website.
- `npm test` runs the tests against a pretend shop.

If it breaks, [tell us](https://hatsandstuff.com/contact). The code is MIT licensed so take what you like, but the wizard
is ours.
