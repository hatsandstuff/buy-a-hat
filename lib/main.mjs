// Reads the command and hands over: to a conversation (flow.mjs) or to one answer for a script (script.mjs).
import { parseArgs } from 'node:util';
import { clean } from './clean.mjs';
import { EXIT, Visit } from './flow.mjs';
import * as script from './script.mjs';
import { NAME, Shop, ShopError, shopAddress } from './shop.mjs';
import { Plain, Screen, Stopped } from './ui.mjs';
import { HELP, WORDS } from './words.mjs';

const OPTIONS = {
  country: { type: 'string', default: '' }, 'confirmed-sats': { type: 'string' }, wait: { type: 'boolean' },
  json: { type: 'boolean' }, plain: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
};
const COMMANDS = ['list', 'quote', 'order', 'status'];

/** The exit code. Everything it touches comes in, so the tests can be the terminal and the shop. */
export async function main(argv, { stdin, stdout, stderr, env, fetch, pause, speed, onSignal = () => {} }) {
  const print = (text) => stdout.write(`${text}\n`);
  const complain = (text) => stderr.write(`${text}\n`);
  let args;
  try { args = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true }); } catch (err) {
    complain(WORDS.badFlag(clean(err.message)));
    return EXIT.usage;
  }
  const { values, positionals: [command, ...rest] } = args;
  if (values.help) { stdout.write(HELP); return EXIT.ok; }
  if (values.version) { print(NAME.split(' ')[0]); return EXIT.ok; }
  if (command && !COMMANDS.includes(command)) { complain(WORDS.badFlag(WORDS.noCommand(clean(command, 40)))); return EXIT.usage; }

  const base = shopAddress(env.BUY_A_HAT_SHOP);
  if (!base) { complain(WORDS.badShop); return EXIT.usage; }
  const country = clean(values.country, 20);

  const person = stdin.isTTY && stdout.isTTY && !values.json;
  if (!command || (command === 'status' && person && !values.wait)) {
    if (!person) { complain(WORDS.needsPerson); return EXIT.usage; }
    return converse({ command, base, country, plain: values.plain });
  }
  return answer();

  async function converse({ plain }) {
    const ui = new (plain || env.TERM === 'dumb' ? Plain : Screen)({ stdin, stdout, env, speed });
    onSignal(ui.stop);
    const shop = new Shop({ base, fetch, signal: ui.signal, pause });
    const visit = new Visit({ ui, shop });
    try {
      if (!shop.real) ui.say(WORDS.testShop(shop.host), 'orange');
      if (!command) return await visit.run(country);
      const link = shop.link(await ui.ask({ label: WORDS.whichOrder }));
      if (!link) { ui.say(WORDS.notALink); return EXIT.usage; }
      return await visit.follow(link);
    } catch (err) {
      if (ui.signal.aborted || err instanceof Stopped) return visit.stopped();
      if (!(err instanceof ShopError)) {
        // A fault of ours. If an order is under way, what matters about it is said before the details.
        if (visit.stage !== 'looking') visit.stopped();
        throw err;
      }
      ui.tickerDone();
      visit.explain(err);
      return EXIT.failed;
    } finally { ui.close(); }
  }

  async function answer() {
    const stopping = new AbortController();
    onSignal(() => stopping.abort(new Stopped()));
    const shop = new Shop({ base, fetch, signal: stopping.signal, pause });
    const failed = (message, exit, details = {}) => {
      if (values.json) print(JSON.stringify({ error: message, ...details }, null, 2));
      else complain(message);
      return exit;
    };
    try {
      if (!shop.real) complain(WORDS.testShop(shop.host));
      const said = command === 'list' ? await script.list(shop, rest, country)
        : command === 'quote' ? await script.quote(shop, await script.readInput(stdin))
        : command === 'order' ? await script.order(shop, rest[0], values['confirmed-sats'])
        : await script.status(shop, await script.readInput(stdin), values.wait);
      print(values.json ? JSON.stringify(said.data, null, 2) : said.lines.join('\n'));
      return said.exit ?? EXIT.ok;
    } catch (err) {
      const ordering = command === 'order' && (stopping.signal.aborted || err.ordered);
      if (ordering) return failed(err.status === 409 ? WORDS.lostOrder : WORDS.unseenOrder, stopping.signal.aborted ? EXIT.stopped : EXIT.unknown);
      if (stopping.signal.aborted) return failed(command === 'status' ? WORDS.stoppedAfter : WORDS.stoppedNothing, EXIT.stopped);
      if (err instanceof script.Refusal) return failed(err.message, err.exit, err.details);
      if (!(err instanceof ShopError)) throw err;
      const words = err.kind === 'refused' ? err.message : err.kind === 'strange' ? WORDS.strange
        : `${WORDS.unreachable(shop.host)}${err.message ? ` ${WORDS.shopSays(err.message)}` : ''}`;
      return failed(words, EXIT.failed, err.code ? { code: err.code } : {});
    }
  }
}
