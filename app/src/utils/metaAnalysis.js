// Metagame analysis for one event's decklists.
//
// Pure functions with no React or DOM, so the same rules apply to every event file in
// src/data/events/. Event schema: { event, format, cut, source, decks: [{ place, top8,
// player, archetype, main: [[card, count, type]], side: [[card, count]] }] }.

export const TYPE_ORDER = ['Creatures', 'Artifacts', 'Enchantments', 'Instants', 'Sorceries', 'Lands'];

// Snow-covered and regular basics count as the same card when comparing.
export const basicKey = (card) => card.replace(/^Snow-Covered /, '');

export const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

// The source lists the Top 8 without a final ranking, so never show 1st, 2nd... for them.
export const placeLabel = (d) => (d.top8 ? 'Top 8' : `#${d.place}`);
export const finishLabel = (d) => (d.top8 ? 'Top 8' : ordinal(d.place));
export const lastName = (player) => player.trim().split(/\s+/).slice(-1)[0];

export const deckSize = (d) => d.main.reduce((s, x) => s + x[1], 0);
export const landCount = (d) => d.main.filter((x) => x[2] === 'Lands').reduce((s, x) => s + x[1], 0);

const zoneMap = (d, zone) => {
  const m = {};
  for (const [card, n] of d[zone]) {
    const k = basicKey(card);
    m[k] = (m[k] || 0) + n;
  }
  return m;
};
export const mainMap = (d) => zoneMap(d, 'main');

// Main-deck overlap: sum over every card of the smaller of the two counts.
export function overlap(a, b) {
  const x = mainMap(a);
  const y = mainMap(b);
  let s = 0;
  for (const k in x) if (y[k]) s += Math.min(x[k], y[k]);
  return s;
}

// Shared by all: sum over every card of the smallest count across all lists.
export function sharedByAll(ds) {
  const maps = ds.map(mainMap);
  const keys = new Set(maps.flatMap(Object.keys));
  let s = 0;
  for (const k of keys) s += Math.min(...maps.map((m) => m[k] || 0));
  return s;
}

// Mana colours for each archetype tab's accent, matched on the archetype name.
const COLOURS = [
  ['Mono Red', '#c0392b'], ['Mono Blue', '#2a6db5'], ['Mono White', '#9a7b16'], ['Mono Black', '#4a4a55'],
  ['Mono Green', '#2f7a3b'], ['Dimir', '#5b3f8c'], ['Azorius', '#2a6db5'], ['Boros', '#c4512a'],
  ['Gruul', '#a2561c'], ['Sultai', '#2c6b5a'], ['Naya', '#a86a12'], ['Grixis', '#7a2f3a'],
  ['Esper', '#4a5a8a'], ['Golgari', '#4b5a2a'], ['Izzet', '#6a3fa0'], ['Rakdos', '#8a2f2f'],
  ['Selesnya', '#4f7a2f'], ['Orzhov', '#6b6370'], ['Simic', '#2a7a7a'], ['Jund', '#7a4a1e'],
  ['Bant', '#2f6a6a'], ['Abzan', '#5a6a3a'], ['Jeskai', '#9a4a2a'], ['Mardu', '#8a3a2a'],
  ['Temur', '#2a6a5a'], ['Tron', '#9a5a1e'], ['Elves', '#2f7a3b'], ['Bogles', '#2f7a3b'],
  ['Spy', '#3f6b2f'], ['Dredge', '#4b5a2a'], ['Fog', '#3d5a4a'], ['Storm', '#b0402a'],
  ['Robots', '#4f5d6b'], ['Affinity', '#4f5d6b'],
];
export const archetypeColour = (name) => (COLOURS.find(([k]) => name.includes(k)) || [0, '#3a4250'])[1];

const typeRank = (k) => {
  if (k === 'Sideboard') return 99;
  const i = TYPE_ORDER.indexOf(k);
  return i === -1 ? TYPE_ORDER.indexOf('Lands') - 0.5 : i; // unknown types sit just before Lands
};

export function prepareEvent(raw, notes = {}) {
  // Optional "archetypeGroups": { "Shown name": ["Name on source", ...] } combines archetypes.
  // Each deck keeps its source name in listedAs.
  const groupOf = {};
  for (const [to, from] of Object.entries(raw.archetypeGroups || {})) for (const f of from) groupOf[f] = to;
  const decks = raw.decks.map((d) => ({
    ...d,
    archetype: groupOf[d.archetype] || d.archetype,
    listedAs: d.archetype,
    main: d.main || [],
    side: d.side || [],
  }));
  const byArch = {};
  for (const d of decks) (byArch[d.archetype] = byArch[d.archetype] || []).push(d);
  for (const k in byArch) byArch[k].sort((a, b) => a.place - b.place);
  const best = (a) => Math.min(...byArch[a].map((d) => d.place));
  const names = Object.keys(byArch).sort(
    (a, b) => byArch[b].length - byArch[a].length || best(a) - best(b) || a.localeCompare(b),
  );
  // Card type by merged name (first printing seen wins).
  const kind = {};
  for (const d of decks) for (const [c, , t] of d.main) {
    const k = basicKey(c);
    if (!kind[k]) kind[k] = t;
  }
  // Source names that were combined still resolve: search, ?a= links and saved tabs.
  const aliases = {};
  for (const [from, to] of Object.entries(groupOf)) if (byArch[to]) aliases[from] = to;
  const slugs = {};
  for (const [from, to] of Object.entries(aliases)) slugs[slugify(from)] = to;
  for (const a of names) slugs[slugify(a)] = a;
  const top8 = decks.filter((d) => d.top8);
  let host = '';
  try { host = new URL(raw.source).hostname.replace(/^www\./, ''); } catch { /* no source */ }
  return {
    title: raw.event,
    format: raw.format,
    cut: raw.cut,
    source: raw.source,
    sourceHost: host,
    decks,
    byArch,
    names,
    slugs,
    aliases,
    kind,
    curated: notes || {},
    stats: {
      decklists: decks.length,
      archetypes: names.length,
      singletons: names.filter((a) => byArch[a].length === 1).length,
      top8Slots: top8.length,
      top8Archetypes: new Set(top8.map((d) => d.archetype)).size,
      maxCopies: Math.max(...names.map((a) => byArch[a].length)),
    },
  };
}

export function overviewRows(ev) {
  return ev.names.map((a) => {
    const ds = ev.byArch[a];
    const bestDeck = ds[0];
    return {
      name: a,
      copies: ds.length,
      top8: ds.some((d) => d.top8),
      best: bestDeck.top8 ? 'Top 8' : `best ${ordinal(bestDeck.place)}`,
      share: (ds.length / ev.decks.length) * 100,
    };
  });
}

// One row per card (snow and regular basics merged), a count per list, and a status.
export function cardRows(ev, ds, zone) {
  const keys = new Map(); // basic key -> Set of printed names
  for (const d of ds) for (const [c] of d[zone]) {
    const k = basicKey(c);
    if (!keys.has(k)) keys.set(k, new Set());
    keys.get(k).add(c);
  }
  const maps = ds.map((d) => zoneMap(d, zone));
  const printed = ds.map((d) => {
    const m = {};
    for (const [c] of d[zone]) m[basicKey(c)] = c;
    return m;
  });
  const N = ds.length;
  const rows = [...keys].map(([k, set]) => {
    const v = maps.map((m) => m[k] || 0);
    const n = v.filter(Boolean).length;
    let status = '';
    if (N > 1) {
      if (n === N) status = new Set(v).size === 1 ? 'Locked' : 'Flex';
      else status = n === 1 ? 'Only one' : 'Some';
    }
    return {
      key: k,
      label: [...set].sort((a, b) => a.length - b.length || a.localeCompare(b)).join(' / '),
      printed: printed.map((m) => m[k] || null),
      v,
      n,
      total: v.reduce((s, x) => s + x, 0),
      status,
      kind: zone === 'side' ? 'Sideboard' : ev.kind[k] || 'Lands',
    };
  });
  return rows.sort(
    (a, b) => typeRank(a.kind) - typeRank(b.kind) || b.n - a.n || b.total - a.total || a.label.localeCompare(b.label),
  );
}

export function typeColumns(ds) {
  const present = new Set(ds.flatMap((d) => d.main.map((x) => x[2])));
  const extra = [...present].filter((t) => !TYPE_ORDER.includes(t)).sort();
  const base = TYPE_ORDER.filter((t) => present.has(t));
  const li = base.indexOf('Lands');
  return li === -1 ? [...base, ...extra] : [...base.slice(0, li), ...extra, 'Lands'];
}

export const typeCount = (d, t) => d.main.filter((x) => x[2] === t).reduce((s, x) => s + x[1], 0);

const fmtRow = (r) => {
  const present = r.v.filter(Boolean);
  return present.every((x) => x === present[0]) && present.length === r.v.length
    ? `${r.v[0]} ${r.label}`
    : `${r.label} (${Math.min(...present)}–${Math.max(...r.v)})`;
};

// Automatic notes, returned as plain data (the page renders and escapes it).
export function autoNotes(ev, ds) {
  const M = cardRows(ev, ds, 'main');
  const S = cardRows(ev, ds, 'side');
  const N = ds.length;
  const sizes = ds.map(deckSize);
  const lands = ds.map(landCount);
  const who = (d) => lastName(d.player);
  return {
    shared: sharedByAll(ds),
    minSize: Math.min(...sizes),
    count: N,
    locked: M.filter((r) => r.status === 'Locked').map(fmtRow),
    flex: M.filter((r) => r.status === 'Flex').map(fmtRow),
    sideAll: S.filter((r) => r.n === N).map(fmtRow),
    mostButNotAll: N > 2
      ? M.filter((r) => r.status === 'Some').map((r) => ({
        card: r.label,
        missing: ds.filter((_, i) => !r.v[i]).map(who),
      }))
      : [],
    onlyOne: ds.map((d, i) => ({
      deck: d,
      main: M.filter((r) => r.n === 1 && r.v[i]).map((r) => `${r.v[i]} ${r.label}`),
      side: S.filter((r) => r.n === 1 && r.v[i]).map((r) => `${r.v[i]} ${r.label}`),
    })).filter((x) => x.main.length || x.side.length),
    lands: new Set(lands).size > 1 ? ds.map((d, i) => `${who(d)} ${lands[i]}`) : null,
    sizes: new Set(sizes).size > 1 || sizes[0] !== 60 ? ds.map((d, i) => `${who(d)} ${sizes[i]}`) : null,
  };
}

// The 3 other archetypes whose single closest list shares the most main-deck cards with any list here.
export function nearest(ev, archetype, ds, limit = 3) {
  const best = {};
  for (const o of ev.decks) {
    if (o.archetype === archetype) continue;
    const v = Math.max(...ds.map((d) => overlap(d, o)));
    if (!best[o.archetype] || v > best[o.archetype].v) best[o.archetype] = { v, deck: o };
  }
  // Stable sort: ties keep the order the archetypes first appear in the event file.
  return Object.values(best).sort((x, y) => y.v - x.v).slice(0, limit);
}

// Search: case-insensitive, accepts partial input or all words in any order.
// aliases maps combined source names to the name shown, so they match too.
export function findArchetypes(query, names, aliases = {}) {
  const t = query.trim().toLowerCase();
  if (!t) return [];
  const terms = [...names.map((a) => [a, a]), ...Object.entries(aliases)];
  const exact = terms.find(([term]) => term.toLowerCase() === t);
  if (exact) return [exact[1]];
  const words = t.split(/\s+/);
  const hits = new Set();
  for (const [term, a] of terms) {
    const l = term.toLowerCase();
    if (l.includes(t) || words.every((w) => l.includes(w))) hits.add(a);
  }
  return names.filter((a) => hits.has(a));
}
