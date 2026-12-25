// The shop's list of products, turned round so you can start from a design ("Wizard") and then choose what it goes on.
//
// The shop lists a cap once per design and a hoodie once with all its designs, and gives the design no name of its own
// on the caps. Its one-line description is the same everywhere, so that is what ties them together.
const list = (v) => (Array.isArray(v) ? v : []);

/** Every thing that can be bought: one product, in one design, stitched or printed. */
export function things(products) {
  const out = [];
  for (const p of list(products)) {
    if (!p?.code || !p.item) continue;
    const base = { product: p.code, item: p.item, type: p.type, sizes: list(p.sizes), days: p.delivery_working_days };
    const stitched = { ...base, stock: p.stock ?? {}, estimate: p.estimate, url: p.url, pictures: p.pictures ?? {} };
    if (p.custom) {
      for (const d of p.design_details?.length ? p.design_details : [{ colours: p.colours }]) {
        out.push({ ...stitched, name: p.name, style: d.name, line: p.description, design: d.code, colours: list(d.colours), custom: p.custom });
      }
    } else if (p.design_details?.length) {
      // `pictures` shows the product's own design, not each of these, so none is offered.
      for (const d of p.design_details) {
        out.push({ ...stitched, name: d.name, line: d.description, design: d.code, colours: list(d.colours), pictures: {} });
      }
    } else if (!p.printed_only) {
      out.push({ ...stitched, name: p.name, line: p.description, colours: list(p.colours) });
    }
    for (const d of list(p.printed?.design_details)) {
      out.push({
        ...base, name: p.printed_only ? p.name : d.name, line: p.printed_only ? p.description : d.description, design: d.code,
        printed: true, colours: list(p.printed.colours), inks: list(d.print_colours), stock: p.printed.stock ?? {},
        estimate: p.printed.estimate, url: p.printed.url ?? p.url, pictures: {},
      });
    }
  }
  return out.filter((t) => t.colours.length);
}

/** The things, gathered by design, in the shop's own order. */
export function designs(products) {
  const found = new Map();
  for (const t of things(products)) {
    const key = `${t.printed ? 'printed' : t.custom?.field ?? ''}|${t.line}`;
    const d = found.get(key) ?? { names: new Set(), line: t.line, printed: t.printed, custom: t.custom, things: [] };
    d.names.add(t.name);
    // A design can have a product of its own as well as a place on the plain one: the same hoodie twice.
    if (!d.things.some((x) => x.item === t.item && x.style === t.style)) d.things.push(t);
    found.set(key, d);
  }
  return [...found.values()].map(({ names, ...d }) => ({ ...d, name: commonName([...names]) }));
}
/** "Wizard" from "Wizard", "Wizard hoodie" and "Wizard tee": the words they all start with, or the first of them. */
function commonName(names) {
  const split = names.map((n) => n.split(' '));
  const shared = split[0].filter((w, i) => split.every((s) => s.slice(0, i + 1).join(' ') === split[0].slice(0, i + 1).join(' ')));
  const name = shared.join(' ');
  return /[\p{L}\p{N}]/u.test(name) ? name : names[0];
}

/** One line of an order, as the API takes it. */
export function lineOf({ thing, colour, size, ink, custom, quantity }) {
  return {
    product: thing.product, colour,
    ...(thing.design ? { design: thing.design } : {}),
    ...(thing.printed ? { made: 'printed' } : {}),
    ...(ink ? { print: ink } : {}),
    ...(size ? { size } : {}),
    ...(custom !== undefined ? { [thing.custom.field]: custom } : {}),
    quantity,
  };
}
