// The talking and the asking. Two ways to do it: Screen, for a terminal that can move its cursor (menus with the arrow
// keys), and Plain, which only ever prints a line and reads a line (for screen readers, old terminals and --plain).
// Both have the same methods, so the shop's own conversation (flow.mjs) doesn't know which it is talking through.
import readline from 'node:readline';
import { cut, inkOnPaper, pad, painter, wantsColour, widthOf, wrap } from './term.mjs';
import { clean } from './clean.mjs';
import { draw } from './qr.mjs';
import { HIGH, NARROW, scenes } from './wizard.mjs';
import { WORDS } from './words.mjs';

export const BACK = Symbol('back');
/** Ctrl-C, Ctrl-D, or the terminal going away. */
export class Stopped extends Error {}

const LONGEST_LINE = 78;
const INKS = { b: 'blue', o: 'orange', w: 'bold', s: 'brown', d: 'dim' };

class Talker {
  constructor({ stdin, stdout, env, speed = 1 }) {
    this.in = stdin;
    this.out = stdout;
    this.colour = wantsColour(env, stdout);
    this.paint = painter(this.colour, env);
    /** 0 in the tests: moving pictures take no time. */
    this.speed = speed;
    this.stopping = new AbortController();
    /** Aborted by Ctrl-C, whatever is going on: every request is made with it. */
    this.signal = this.stopping.signal;
    this.waiting = null;
    this.signal.addEventListener('abort', () => this.waiting?.());
  }
  get columns() { return Math.max(20, this.out.columns || 80); }
  stop = () => { if (!this.signal.aborted) this.stopping.abort(new Stopped()); };

  line(text = '') { this.out.write(`${text}\n`); }
  /** A sentence or a paragraph, wrapped. */
  say(text, style) {
    for (const l of wrap(text, Math.min(LONGEST_LINE, this.columns - 1))) this.line(style ? this.paint(style, l) : l);
  }
  heading(text) { this.line(); this.say(text, 'bold'); }
  /** Something to copy: a link or an invoice, never wrapped or cut by us, so it copies in one piece. */
  copyable(text) { this.line(text); }
  /** Two columns, the second lined up. */
  rows(rows) {
    const left = Math.max(...rows.map(([a]) => widthOf(a)));
    const right = Math.max(...rows.map(([, b]) => widthOf(b)));
    if (left + right + 4 > this.columns) for (const [a, b] of rows) this.line(`  ${cut(a, this.columns - 3)}\n    ${b}`);
    else for (const [a, b, style] of rows) {
      this.line(`  ${this.paint(style, `${pad(a, left)}  ${' '.repeat(right - widthOf(b))}${b}`)}`);
    }
  }
  async wizard() {}
  close() {}
}

export class Screen extends Talker {
  constructor(io) {
    super(io);
    this.keys = [];
    readline.emitKeypressEvents(this.in);
    this.in.setRawMode?.(true);
    this.onKey = (text, key = {}) => {
      if (key.ctrl && (key.name === 'c' || key.name === 'd')) return this.stop();
      this.keys.push({ text, name: key.name, ctrl: key.ctrl, meta: key.meta });
      this.waiting?.();
    };
    this.in.on('keypress', this.onKey);
    this.in.on('end', this.stop);
    this.in.resume();
  }
  close() {
    this.in.off('keypress', this.onKey);
    this.in.off('end', this.stop);
    this.in.setRawMode?.(false);
    this.in.pause();
    this.out.write('\u001b[?25h');
  }

  async key() {
    while (!this.keys.length) {
      this.signal.throwIfAborted();
      await new Promise((resolve) => { this.waiting = resolve; });
      this.waiting = null;
    }
    this.signal.throwIfAborted();
    return this.keys.shift();
  }
  /** Keys pressed before a question was on the screen are no answer to it. */
  forget() { this.keys.length = 0; }
  /** All but the letters: for the first question of all, which somebody quick may start to answer while the wizard is on. */
  forgetButLetters() {
    const letters = this.keys.filter((k) => k.text && !k.ctrl && !k.meta && clean(k.text).trim());
    this.keys.splice(0, Infinity, ...letters);
  }
  pressed(name) {
    const hit = this.keys.some((k) => k.name === name);
    this.forget();
    return hit;
  }

  /** The wizard and his lightning, about two seconds of it. Any key goes straight to the last picture, and is kept.
   *  Ctrl-C does the same, and is left for whoever asks next. `short`: one strike. */
  async wizard({ short = false } = {}) {
    const { columns } = this;
    const rows = this.out.rows || 24;
    if (columns <= NARROW || rows <= HIGH) return;
    const all = scenes({ columns: columns - 1, short });
    const seen = this.keys.length;
    let drawn = false;
    this.out.write('\u001b[?25l');
    try {
      for (const [i, scene] of all.entries()) {
        const last = i === all.length - 1;
        const hurry = this.signal.aborted || this.keys.length > seen || this.columns !== columns;
        if (hurry && !last) continue;
        // After the window has changed width, what's above may have wrapped: he is drawn again below it.
        const up = drawn && this.columns === columns ? `\u001b[${HIGH}A\r` : '';
        this.out.write(up + scene.rows.map((row) => `${this.inked(row)}\u001b[K\n`).join(''));
        drawn = true;
        if (!last) await this.moment(scene.ms * this.speed);
      }
    } finally { this.out.write('\u001b[?25h'); }
  }
  /** Some time, or less if a key is pressed. */
  async moment(ms) {
    let timer;
    await new Promise((resolve) => { this.waiting = resolve; timer = setTimeout(resolve, ms); });
    clearTimeout(timer);
    this.waiting = null;
  }
  /** One row of a picture, with the neighbours of one colour painted together. */
  inked(row) {
    const end = row.findLastIndex(([c]) => c !== ' ') + 1;
    let text = '';
    for (let from = 0, to; from < end; from = to) {
      for (to = from + 1; to < end && row[to][1] === row[from][1];) to++;
      text += this.paint(INKS[row[from][1]], row.slice(from, to).map(([c]) => c).join(''));
    }
    return text;
  }

  /** One from a list. Typing narrows it; Escape goes back. An option is { label, note, value, off }. */
  async select({ title, options, hint = '', back = true, find = options.length > 8, early = false }) {
    if (early) this.forgetButLetters(); else this.forget();
    let typed = '';
    let at = Math.max(0, options.findIndex((o) => !o.off));
    let drawn = 0;
    const rub = () => { if (drawn) this.out.write(`\u001b[${drawn}A\r\u001b[J`); drawn = 0; };
    const matching = () => {
      const words = typed.toLowerCase().split(' ').filter(Boolean);
      return options.filter((o) => words.every((w) => `${o.label} ${o.note ?? ''}`.toLowerCase().includes(w)));
    };
    this.out.write('\u001b[?25l');
    try {
      for (;;) {
        const list = matching();
        at = Math.min(at, Math.max(0, list.length - 1));
        const width = this.columns - 1;
        const room = Math.max(3, Math.min(10, (this.out.rows || 24) - 5));
        const top = Math.min(Math.max(0, at - Math.floor(room / 2)), Math.max(0, list.length - room));
        const shown = list.slice(top, top + room);
        const labels = Math.min(Math.max(0, ...list.map((o) => widthOf(o.label))), list.some((o) => o.note) ? 34 : width, width - 2);
        const lines = [this.paint('bold', cut(title, width))];
        if (find) lines.push(typed ? cut(`${WORDS.find}: ${typed}`, width) : this.paint('dim', cut(WORDS.typeToFind, width)));
        shown.forEach((o, i) => {
          const here = top + i === at;
          const label = pad(cut(o.label, labels), labels);
          const note = cut(o.note ?? '', width - 4 - labels);
          const text = o.off ? this.paint('dim', label) : here ? this.paint('orange', label) : label;
          lines.push(`${here ? this.paint('orange', '>') : ' '} ${text}${note && width - labels > 12 ? `  ${this.paint('dim', note)}` : ''}`);
        });
        if (!list.length) lines.push(cut(WORDS.noMatch, width));
        const more = list.length > shown.length ? WORDS.position(at + 1, list.length) : '';
        const how = [back ? WORDS.keysBack : WORDS.keys, hint].filter(Boolean).join('  ');
        const keys = more && widthOf(more) + 2 + widthOf(how) <= width ? `${more}  ${how}` : how;
        lines.push(this.paint('dim', cut(keys, width)));
        rub();
        this.out.write(`${lines.join('\n')}\n`);
        drawn = lines.length;

        const key = await this.key();
        if (key.name === 'up') at = (at - 1 + list.length) % (list.length || 1);
        else if (key.name === 'down' || key.name === 'tab') at = (at + 1) % (list.length || 1);
        else if (key.name === 'pageup') at = Math.max(0, at - room);
        else if (key.name === 'pagedown') at = Math.min(list.length - 1, at + room);
        else if (key.name === 'home') at = 0;
        else if (key.name === 'end') at = list.length - 1;
        else if (key.name === 'escape') {
          if (typed) typed = '';
          else if (back) { rub(); return BACK; }
        } else if (key.name === 'return' || key.name === 'enter') {
          const chosen = list[at];
          if (!chosen || chosen.off) continue;
          rub();
          this.line(`${this.paint('orange', '>')} ${cut(`${title}: `, this.columns - 4)}${cut(chosen.label, Math.max(4, this.columns - 4 - widthOf(title)))}`);
          return chosen.value;
        } else if (key.name === 'backspace') typed = [...typed].slice(0, -1).join('');
        else if (find && key.text && !key.ctrl && !key.meta && clean(key.text)) { typed += clean(key.text); at = 0; }
      }
    } finally { this.out.write('\u001b[?25h'); }
  }

  /** One line typed in. Long text slides sideways, so it never wraps into a mess. */
  async ask({ label, start = '' }) {
    let asked = `${label}:`;
    if (widthOf(asked) + 10 > this.columns) { this.say(asked, 'bold'); asked = '>'; }
    let text = [...start];
    let at = text.length;
    for (;;) {
      const room = Math.max(6, this.columns - widthOf(asked) - 3);
      let from = 0;
      while (widthOf(text.slice(from, at).join('')) >= room) from++;
      let shown = '';
      for (const c of text.slice(from)) { if (widthOf(shown + c) > room) break; shown += c; }
      const behind = widthOf(shown) - widthOf(text.slice(from, at).join(''));
      this.out.write(`\r\u001b[K${this.paint('bold', asked)} ${shown}${behind > 0 ? `\u001b[${behind}D` : ''}`);
      const key = await this.key();
      if (key.name === 'return' || key.name === 'enter') { this.line(); return text.join('').trim(); }
      if (key.name === 'escape') { this.line(); return BACK; }
      if (key.name === 'left') at = Math.max(0, at - 1);
      else if (key.name === 'right') at = Math.min(text.length, at + 1);
      else if (key.name === 'home' || (key.ctrl && key.name === 'a')) at = 0;
      else if (key.name === 'end' || (key.ctrl && key.name === 'e')) at = text.length;
      else if (key.ctrl && key.name === 'u') { text = text.slice(at); at = 0; }
      else if (key.name === 'backspace') { if (at) text.splice(--at, 1); }
      else if (key.name === 'delete') text.splice(at, 1);
      else if (key.text && !key.ctrl && !key.meta) {
        const typed = [...clean(key.text)];
        text.splice(at, 0, ...typed);
        at += typed.length;
      }
    }
  }

  busy(text) { this.ticker(text); }
  /** A line that is written over as things change. */
  ticker(text) { this.out.write(`\r\u001b[K${cut(text, this.columns - 1)}`); }
  tickerDone() { this.out.write('\r\u001b[K'); }

  /** 'drawn', 'too short' (drawn, but not all in view), 'too narrow' (not drawn), or '' for a terminal that shouldn't have one. `flip`: the other way round, for a pale terminal with NO_COLOR. */
  qr(grid, flip = false) {
    if (!grid) return '';
    const border = [4, 2].find((b) => grid.length + 2 * b <= this.columns);
    if (border === undefined) return 'too narrow';
    const light = !this.colour && !flip;
    for (const l of draw(grid, { border, ink: light ? 'light' : 'dark' })) this.line(this.colour ? inkOnPaper(l) : l);
    return Math.ceil(grid.length / 2) + border + 3 > (this.out.rows || 24) ? 'too short' : 'drawn';
  }
}

export class Plain extends Talker {
  constructor(io) {
    super({ ...io, env: { ...io.env, NO_COLOR: '1' } });
    this.lines = [];
    this.reader = readline.createInterface({ input: this.in, output: this.out, terminal: false, historySize: 0 });
    this.reader.on('line', (l) => { this.lines.push(l); this.waiting?.(); });
    this.reader.on('close', this.stop);
  }
  close() { this.reader.off('close', this.stop); this.reader.close(); }
  forget() { this.lines.length = 0; }
  pressed() { return false; }
  async read(prompt) {
    this.out.write(prompt);
    while (!this.lines.length) {
      this.signal.throwIfAborted();
      await new Promise((resolve) => { this.waiting = resolve; });
      this.waiting = null;
    }
    this.signal.throwIfAborted();
    return clean(this.lines.shift()).trim();
  }
  async ask({ label, start = '' }) {
    const typed = await this.read(start ? `${label} (${start}): ` : `${label}: `);
    return typed === '<' ? BACK : typed || start;
  }
  async select({ title, options, back = true }) {
    this.forget();
    this.heading(title);
    options.forEach((o, i) => this.say(`${i + 1}. ${o.label}${o.note ? `, ${o.note}` : ''}`));
    for (;;) {
      const typed = await this.read(`${back ? WORDS.numberOrBack : WORDS.number}: `);
      if (back && typed === '<') return BACK;
      const chosen = /^\d+$/.test(typed) ? options[Number(typed) - 1] : undefined;
      if (chosen && !chosen.off) return chosen.value;
      this.say(chosen ? WORDS.outOfStock(chosen.label) : WORDS.notOnTheList);
    }
  }
  busy(text) { this.line(text); }
  ticker() {}
  tickerDone() {}
  qr() { return ''; }
}
