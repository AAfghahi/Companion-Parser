// Metagame analysis for one event's decklists.
//
// Pure functions with no React or DOM, so the same rules apply to every event file in
// src/data/events/. Event schema (see scripts/import-event.mjs):
//   { event, format, cut, field?, source, archetypeGroups?, cardTypes?, decks: [{
//       id?, archetype, filedAs?, cutArchetype?, place?, top8?, player?,
//       main: [[card, count, type?]], side: [[card, count]] }] }
// A deck with a place made the cut (e.g. the Top 64). The rest are the wider field.
// A main-deck card's type comes from its entry or, failing that, from cardTypes.

export const TYPE_ORDER = ['Creatures', 'Artifacts', 'Enchantments', 'Instants', 'Sorceries', 'Lands'];
export const GRID_GROUPS = ['Lands', 'Creatures', 'Other spells'];
export const gridGroup = (type) => (type === 'Lands' || type === 'Creatures' ? type : 'Other spells');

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
export const fmtNum = (n) => n.toLocaleString('en-US');
export const pct = (a, b) => (b ? (a / b) * 100 : 0);
export const fmtPct = (p) => `${p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1)}%`;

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
export const mainMap = (d) => d.mm || zoneMap(d, 'main');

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
  ['Temur', '#2a6a5a'], ['4c', '#5a4a6a'], ['Tron', '#9a5a1e'], ['Elves', '#2f7a3b'], ['Bogles', '#2f7a3b'],
  ['Spy', '#3f6b2f'], ['Dredge', '#4b5a2a'], ['Fog', '#3d5a4a'], ['Storm', '#b0402a'],
  ['Robots', '#4f5d6b'], ['Affinity', '#4f5d6b'], ['White', '#9a7b16'], ['Gates', '#6a5a3a'],
];
export const archetypeColour = (name) => (COLOURS.find(([k]) => name.includes(k)) || [0, '#3a4250'])[1];

const typeRank = (k) => {
  if (k === 'Sideboard') return 99;
  const i = TYPE_ORDER.indexOf(k);
  return i === -1 ? TYPE_ORDER.indexOf('Lands') - 0.5 : i; // unknown types sit just before Lands
};

const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

export function prepareEvent(raw, notes = {}) {
  // Optional "archetypeGroups": { "Shown name": ["Source name", ...] } combines archetypes.
  // Each deck keeps its source name in listedAs.
  const groupOf = {};
  for (const [to, from] of Object.entries(raw.archetypeGroups || {})) for (const f of from) groupOf[f] = to;
  const types = raw.cardTypes || {};
  const decks = raw.decks.map((d, i) => {
    const main = (d.main || []).map(([c, n, t]) => [c, n, t || types[c] || 'Other']);
    const deck = {
      ...d,
      key: d.id || `deck-${i}`,
      archetype: groupOf[d.archetype] || d.archetype,
      listedAs: d.archetype,
      madeCut: d.place != null,
      top8: !!d.top8,
      main,
      side: d.side || [],
    };
    deck.mm = zoneMap(deck, 'main');
    deck.sm = zoneMap(deck, 'side');
    return deck;
  });
  const byArch = {};
  for (const d of decks) (byArch[d.archetype] = byArch[d.archetype] || []).push(d);
  // Decks that made the cut first, by place; then the rest by file order.
  const order = (a, b) => (a.madeCut === b.madeCut
    ? (a.madeCut ? a.place - b.place : natural(a.key, b.key))
    : (a.madeCut ? -1 : 1));
  for (const k in byArch) byArch[k].sort(order);
  const cutOf = (a) => byArch[a].filter((d) => d.madeCut);
  const best = (a) => Math.min(Infinity, ...cutOf(a).map((d) => d.place));
  const names = Object.keys(byArch).sort(
    (a, b) => byArch[b].length - byArch[a].length || best(a) - best(b) || a.localeCompare(b),
  );
  // Card type by merged name (first printing seen wins).
  const kind = {};
  for (const d of decks) for (const [c, , t] of d.main) {
    const k = basicKey(c);
    if (!kind[k]) kind[k] = t;
  }
  // Names that no longer head a tab still resolve: combined source names and the names the
  // cut page used. Used by search, ?a= links and saved tabs.
  const aliases = {};
  for (const [from, to] of Object.entries(groupOf)) if (byArch[to] && from !== to) aliases[from] = to;
  for (const d of decks) if (d.cutArchetype && !byArch[d.cutArchetype]) aliases[d.cutArchetype] = d.archetype;
  const slugs = {};
  for (const [from, to] of Object.entries(aliases)) slugs[slugify(from)] = to;
  for (const a of names) slugs[slugify(a)] = a;
  const cut = decks.filter((d) => d.madeCut);
  const top8 = decks.filter((d) => d.top8);
  let host = '';
  try { host = new URL(raw.source).hostname.replace(/^www\./, ''); } catch { /* no source */ }
  return {
    title: raw.event,
    format: raw.format,
    cut: raw.cut || 'cut',
    field: raw.field || '',
    source: raw.source,
    sourceHost: host,
    decks,
    byArch,
    names,
    slugs,
    aliases,
    kind,
    curated: notes || {},
    misc: new Set(raw.miscArchetypes || []),
    hasField: decks.some((d) => !d.madeCut),
    stats: {
      decklists: decks.length,
      archetypes: names.length,
      singletons: names.filter((a) => byArch[a].length === 1).length,
      cutSize: cut.length,
      cutArchetypes: new Set(cut.map((d) => d.archetype)).size,
      top8Slots: top8.length,
      top8Archetypes: new Set(top8.map((d) => d.archetype)).size,
      maxCopies: Math.max(...names.map((a) => byArch[a].length)),
    },
  };
}

export function overviewRows(ev) {
  return ev.names.map((a, i) => {
    const ds = ev.byArch[a];
    const cut = ds.filter((d) => d.madeCut);
    const bestDeck = cut[0];
    return {
      name: a,
      order: i,
      copies: ds.length,
      cut: cut.length,
      top8: ds.some((d) => d.top8),
      bestPlace: bestDeck ? bestDeck.place : Infinity,
      best: bestDeck ? finishLabel(bestDeck) : '–',
      share: pct(ds.length, ev.decks.length),
      conversion: pct(cut.length, ds.length),
    };
  });
}

// Column label for a deck: its player for decks that made the cut, else its list number.
export function deckLabel(d, combined) {
  if (d.madeCut) return d.player;
  const m = /_(\d+)$/.exec(d.key);
  if (d.filedAs) return `${d.filedAs} ${m ? m[1] : ''}`.trim();
  if (combined) return `${d.listedAs} ${m ? m[1] : ''}`.trim();
  return m ? `List ${m[1]}` : d.key;
}

// One row per card (snow and regular basics merged), a count per list, and a status.
export function cardRows(ev, ds, zone) {
  const keys = new Map(); // basic key -> Set of printed names
  for (const d of ds) for (const [c] of d[zone]) {
    const k = basicKey(c);
    if (!keys.has(k)) keys.set(k, new Set());
    keys.get(k).add(c);
  }
  const maps = ds.map((d) => (zone === 'main' ? mainMap(d) : zoneMap(d, zone)));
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

const fmtRow = (r) => {
  const present = r.v.filter(Boolean);
  return present.every((x) => x === present[0]) && present.length === r.v.length
    ? `${r.v[0]} ${r.label}`
    : `${r.label} (${Math.min(...present)}–${Math.max(...r.v)})`;
};

// Automatic notes for a handful of named lists (those that made the cut), as plain data.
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

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const fix1 = (x) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');

// Notes for an archetype's whole field (every list, named or not), as plain data.
export function fieldNotes(ev, ds) {
  const N = ds.length;
  const M = cardRows(ev, ds, 'main');
  const S = cardRows(ev, ds, 'side');
  const lands = ds.map(landCount);
  const sizes = ds.map(deckSize);
  const inAll = M.filter((r) => r.n === N).map((r) => (r.status === 'Locked'
    ? `${r.v[0]} ${r.label}`
    : `${r.label} (${Math.min(...r.v)}–${Math.max(...r.v)}, avg ${fix1(avg(r.v))})`));
  const most = M.filter((r) => r.n < N && r.n / N >= 0.5)
    .sort((a, b) => b.n - a.n || b.total - a.total)
    .map((r) => `${r.label} (${fmtPct(pct(r.n, N))}, avg ${fix1(r.total / N)})`);
  const sideMost = S.filter((r) => r.n / N >= 0.5)
    .sort((a, b) => b.n - a.n || b.total - a.total)
    .map((r) => `${r.label} (${fmtPct(pct(r.n, N))})`);

  // Where the lists that made the cut differ from the rest, in average copies per deck.
  const cut = ds.filter((d) => d.madeCut);
  const rest = ds.filter((d) => !d.madeCut);
  let more = [];
  let fewer = [];
  if (cut.length >= 2 && rest.length >= 3) {
    const ci = ds.map((d) => d.madeCut);
    const diffs = M.map((r) => {
      const a = avg(r.v.filter((_, i) => ci[i]));
      const b = avg(r.v.filter((_, i) => !ci[i]));
      return { label: r.label, a, b, d: a - b };
    }).filter((x) => Math.abs(x.d) >= 0.75);
    const show = (x) => `${x.label} (${fix1(x.a)} vs ${fix1(x.b)})`;
    more = diffs.filter((x) => x.d > 0).sort((x, y) => y.d - x.d).slice(0, 6).map(show);
    fewer = diffs.filter((x) => x.d < 0).sort((x, y) => x.d - y.d).slice(0, 6).map(show);
  }
  return {
    count: N,
    shared: sharedByAll(ds),
    minSize: Math.min(...sizes),
    inAll,
    most,
    sideMost,
    lands: { avg: fix1(avg(lands)), min: Math.min(...lands), max: Math.max(...lands) },
    sizes: new Set(sizes).size > 1 ? { min: Math.min(...sizes), max: Math.max(...sizes) } : null,
    cutCount: cut.length,
    restCount: rest.length,
    more,
    fewer,
  };
}

// The aggregate grid: rows of cards with per-deck counts, the average and share over `shown`.
export function aggregateRows(ev, all, shown) {
  const zones = [];
  for (const zone of ['main', 'side']) {
    const byKey = new Map();
    for (const d of all) for (const [c] of d[zone]) {
      const k = basicKey(c);
      if (!byKey.has(k)) byKey.set(k, new Set());
      byKey.get(k).add(c);
    }
    const maps = shown.map((d) => (zone === 'main' ? mainMap(d) : d.sm || zoneMap(d, 'side')));
    const printed = shown.map((d) => {
      const m = {};
      for (const [c] of d[zone]) m[basicKey(c)] = c;
      return m;
    });
    const rows = [];
    for (const [k, set] of byKey) {
      const v = maps.map((m) => m[k] || 0);
      const n = v.filter(Boolean).length;
      const total = v.reduce((s, x) => s + x, 0);
      rows.push({
        key: `${zone}:${k}`,
        card: k,
        zone,
        label: [...set].sort((a, b) => a.length - b.length || a.localeCompare(b)).join(' / '),
        group: zone === 'side' ? 'Sideboard' : gridGroup(ev.kind[k] || 'Lands'),
        printed: printed.map((m) => m[k] || null),
        v,
        n,
        avg: shown.length ? total / shown.length : 0,
        share: pct(n, shown.length),
      });
    }
    rows.sort((a, b) => b.n - a.n || b.avg - a.avg || a.label.localeCompare(b.label));
    zones.push(...rows);
  }
  const groups = [...GRID_GROUPS, 'Sideboard'].map((g) => ({ group: g, rows: zones.filter((r) => r.group === g) }));
  return groups.filter((g) => g.rows.length);
}

// Per-deck counts for the summary rows (Lands, Creatures, Other spells, Total).
export function shapeOf(d) {
  const s = { Lands: 0, Creatures: 0, 'Other spells': 0, Total: 0 };
  for (const [, n, t] of d.main) {
    s[gridGroup(t)] += n;
    s.Total += n;
  }
  return s;
}

// Aggregate decklist (Frank Karsten's method). Every copy of a card is a slot: the k-th copy is
// weighted by the share of lists playing at least k copies, so a card's slots add up to its
// average count. The highest-weighted slots fill the most common deck size (main) and
// sideboard size. Snow and regular basics are pooled, shown under the more common printing.
export function aggregateDeck(ds) {
  const N = ds.length;
  const mode = (xs) => {
    const c = new Map();
    for (const x of xs) c.set(x, (c.get(x) || 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  };
  const build = (zone, size) => {
    const counts = new Map(); // key -> per-deck counts
    const printings = new Map(); // key -> Map(printed name -> copies)
    const types = new Map();
    ds.forEach((d, i) => {
      for (const [c, n, t] of d[zone]) {
        const k = basicKey(c);
        if (!counts.has(k)) counts.set(k, new Array(N).fill(0));
        counts.get(k)[i] += n;
        if (!printings.has(k)) printings.set(k, new Map());
        printings.get(k).set(c, (printings.get(k).get(c) || 0) + n);
        if (t && !types.has(k)) types.set(k, t);
      }
    });
    const slots = [];
    const stats = new Map();
    for (const [k, v] of counts) {
      const total = v.reduce((s, x) => s + x, 0);
      const played = v.filter(Boolean).length;
      stats.set(k, { avg: total / N, share: pct(played, N) });
      for (let c = 1; c <= Math.max(...v); c++) {
        slots.push({ k, w: v.filter((x) => x >= c).length / N, avg: total / N });
      }
    }
    slots.sort((a, b) => b.w - a.w || b.avg - a.avg || a.k.localeCompare(b.k));
    // Main deck: lands and spells fill separately, the land count set to the average rounded,
    // so heavily-played basics cannot crowd out spells (or the reverse).
    const isLand = (sl) => (types.get(sl.k) || 'Lands') === 'Lands';
    let pools = [[slots, size]];
    if (zone === 'main') {
      const lands = Math.round(avg(ds.map(landCount)));
      pools = [[slots.filter(isLand), lands], [slots.filter((sl) => !isLand(sl)), size - lands]];
    }
    const picked = new Map();
    let tie = false;
    let left = 0;
    const rest = [];
    for (const [pool, n] of pools) {
      const take = pool.slice(0, n);
      for (const sl of take) picked.set(sl.k, (picked.get(sl.k) || 0) + 1);
      if (take.length && pool[n] && pool[n].w === take[take.length - 1].w) tie = true;
      left += n - take.length;
      rest.push(...pool.slice(n));
    }
    // If one pool ran short, fill from what is left of the other.
    rest.sort((a, b) => b.w - a.w || b.avg - a.avg || a.k.localeCompare(b.k));
    for (const sl of rest.slice(0, left)) picked.set(sl.k, (picked.get(sl.k) || 0) + 1);
    return {
      tie,
      cards: [...picked].map(([k, n]) => ({
        card: [...printings.get(k)].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0],
        n,
        avg: stats.get(k).avg,
        share: stats.get(k).share,
        group: zone === 'side' ? 'Sideboard' : gridGroup(types.get(k) || 'Lands'),
      })).sort((a, b) => b.n - a.n || b.avg - a.avg || a.card.localeCompare(b.card)),
    };
  };
  const mainSize = mode(ds.map(deckSize));
  const sideSize = mode(ds.map((d) => d.side.reduce((s, x) => s + x[1], 0)));
  const main = build('main', mainSize);
  const side = build('side', sideSize);
  return { count: N, mainSize, sideSize, main: main.cards, side: side.cards, tie: main.tie || side.tie };
}

// Plain-text list (MTGO / Arena import style).
export const deckText = (agg) => [
  ...agg.main.map((c) => `${c.n} ${c.card}`),
  ...(agg.side.length ? ['', 'Sideboard', ...agg.side.map((c) => `${c.n} ${c.card}`)] : []),
].join('\n');

// The 3 other archetypes whose single closest list shares the most main-deck cards with any list here.
export function nearest(ev, archetype, ds, limit = 3) {
  const best = {};
  for (const o of ev.decks) {
    if (o.archetype === archetype) continue;
    let v = 0;
    for (const d of ds) {
      const x = overlap(d, o);
      if (x > v) v = x;
    }
    const b = best[o.archetype];
    // Ties go to the list that made the cut, then the better place.
    if (!b || v > b.v || (v === b.v && o.madeCut && (!b.deck.madeCut || o.place < b.deck.place))) {
      best[o.archetype] = { v, deck: o };
    }
  }
  // Stable sort: ties keep the order the archetypes first appear in the event file.
  return Object.values(best).sort((x, y) => y.v - x.v).slice(0, limit);
}

// Search: case-insensitive, accepts partial input or all words in any order.
// aliases maps other names (combined source names, cut-page names) to the name shown.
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
