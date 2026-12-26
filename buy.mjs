#!/usr/bin/env node
// Buy a hat from your terminal. The program is in lib/, in plain JavaScript, with nothing to install or build:
//   shop.mjs       the only file that uses the network, and the rules about placing one order
//   flow.mjs       the conversation, from looking around to paid
//   script.mjs     the same for scripts and agents
//   ui.mjs         the terminal: menus, typing, and a plain version of both
//   words.mjs      everything it says
//   wizard.mjs     the wizard and his lightning
//   catalogue.mjs, address.mjs, bolt11.mjs, qr.mjs, clean.mjs, term.mjs   one small job each
import { main } from './lib/main.mjs';

const stops = [];
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stops.forEach((stop) => stop()));
process.stdout.on('error', (err) => { if (err.code !== 'EPIPE') throw err; });
process.exitCode = await main(process.argv.slice(2), {
  stdin: process.stdin, stdout: process.stdout, stderr: process.stderr, env: process.env, fetch: globalThis.fetch,
  onSignal: (stop) => stops.push(stop),
});
