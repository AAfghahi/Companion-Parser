#!/usr/bin/env node
// Build an event file for the Events pages from a folder of decklist CSVs.
//
//   node app/scripts/import-event.mjs \
//     --csv  path/to/Decklists          (one folder per archetype, one CSV per deck:
//                                        card_name,quantity,section with section mainboard|sideboard)
//     --cut  path/to/top-cut.json        (optional: decklists that made the cut, in the
//                                        { event, cut, source, decks: [{ place, top8, player,
//                                        archetype, main, side }] } format; they are found in the
//                                        CSVs by matching contents and marked with their place)
//     --out  app/src/data/events/<slug>.json
//     [--meta path/to/meta.json]         (optional: event, format, cut, field, source, notes,
//                                        archetypeGroups, miscArchetypes (catch-all groups that get
//                                        no aggregate list), reassign ({ "<csv file name>": "<archetype>" }
//                                        for lists filed in the wrong folder); defaults to the --cut file's, then --out's)
//
// Card types come from the --cut file where it has them, then from scripts/card-types-cache.json,
// then from Scryfall (api.scryfall.com) for anything still unknown. New lookups are added to the
// cache, so a re-run makes no network calls. Nothing here runs at build time.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(here, 'card-types-cache.json');

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
if (!args.csv || !args.out) {
  console.error('Usage: import-event.mjs --csv <folder> --out <file.json> [--cut <top-cut.json>] [--meta <meta.json>]');
  process.exit(1);
}

const readJson = (p) => (p && fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
const front = (name) => name.split(' // ')[0].trim();

// Minimal CSV parser: quoted fields, doubled quotes, CRLF.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

// Type buckets, in the order a card's type line decides them.
function bucket(typeLine) {
  const t = front(typeLine);
  if (/\bLand\b/.test(t)) return 'Lands';
  if (/\bCreature\b/.test(t)) return 'Creatures';
  if (/\bArtifact\b/.test(t)) return 'Artifacts';
  if (/\bEnchantment\b/.test(t)) return 'Enchantments';
  if (/\bInstant\b/.test(t)) return 'Instants';
  if (/\bSorcery\b/.test(t)) return 'Sorceries';
  if (/\bPlaneswalker\b/.test(t)) return 'Planeswalkers';
  if (/\bBattle\b/.test(t)) return 'Battles';
  return 'Other';
}

const cut = readJson(args.cut);
const meta = readJson(args.meta) || cut || readJson(args.out) || {};

// Canonical spelling and types: cut file first, then cache.
const canonical = new Map(); // lower-case front name -> spelling
const types = {}; // spelling -> bucket
const cache = readJson(CACHE) || {};
for (const [name, info] of Object.entries(cache)) {
  canonical.set(name.toLowerCase(), name);
  types[name] = info;
}
for (const d of cut?.decks || []) {
  for (const [c, , t] of d.main) {
    canonical.set(c.toLowerCase(), c);
    if (t) types[c] = t;
  }
  for (const [c] of d.side) if (!canonical.has(c.toLowerCase())) canonical.set(c.toLowerCase(), c);
}

// Read the CSVs.
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const decks = [];
for (const dir of fs.readdirSync(args.csv).sort(natural)) {
  const full = path.join(args.csv, dir);
  if (!fs.statSync(full).isDirectory()) continue;
  for (const file of fs.readdirSync(full).filter((f) => f.endsWith('.csv')).sort(natural)) {
    const main = new Map(), side = new Map();
    for (const r of parseCsv(fs.readFileSync(path.join(full, file), 'utf8'))) {
      const name = front(r.card_name);
      const zone = /^side/i.test(r.section) ? side : main;
      const k = name.toLowerCase();
      if (!canonical.has(k)) canonical.set(k, name);
      zone.set(k, (zone.get(k) || 0) + Number(r.quantity));
    }
    decks.push({ id: file.replace(/\.csv$/, ''), archetype: dir.replace(/_/g, ' '), main, side });
  }
}
console.log(`Read ${decks.length} decklists in ${new Set(decks.map((d) => d.archetype)).size} archetype folders.`);

// Lists filed under the wrong archetype: move them, remembering the folder they came from.
for (const [id, to] of Object.entries(meta.reassign || {})) {
  const d = decks.find((x) => x.id === id);
  if (!d) { console.warn(`  reassign: no list called ${id}`); continue; }
  d.filedAs = d.archetype;
  d.archetype = to;
  console.log(`  moved ${id} from ${d.filedAs} to ${to}`);
}

// Look up types for cards still unknown.
const unknown = [...new Set(decks.flatMap((d) => [...d.main.keys()]))]
  .map((k) => canonical.get(k))
  .filter((n) => !types[n]);
if (unknown.length) {
  console.log(`Looking up ${unknown.length} card types on Scryfall…`);
  for (let i = 0; i < unknown.length; i += 75) {
    const batch = unknown.slice(i, i + 75);
    const res = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'companion-parser-import/1.0' },
      body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
    });
    if (!res.ok) throw new Error(`Scryfall answered ${res.status}`);
    const body = await res.json();
    for (const card of body.data) {
      const faceName = front(card.name);
      const line = card.type_line || card.card_faces?.[0]?.type_line || '';
      const asked = batch.find((n) => n.toLowerCase() === faceName.toLowerCase() || n.toLowerCase() === card.name.toLowerCase()) || faceName;
      // Scryfall's spelling wins for cards the cut file did not spell.
      canonical.set(asked.toLowerCase(), faceName);
      types[faceName] = bucket(line);
      cache[faceName] = types[faceName];
    }
    for (const nf of body.not_found || []) console.warn('  not found on Scryfall:', nf.name);
    await new Promise((r) => setTimeout(r, 120)); // Scryfall asks for 50-100 ms between requests
  }
  fs.writeFileSync(CACHE, `${JSON.stringify(Object.fromEntries(Object.entries(cache).sort()), null, 1)}\n`);
}

// Mark decks that made the cut by matching contents (case-insensitive, front faces).
const sig = (main, side) => {
  const z = (m) => [...m].map(([k, n]) => `${k}:${n}`).sort().join('|');
  return `${z(main)}#${z(side)}`;
};
const toMap = (list) => {
  const m = new Map();
  for (const [c, n] of list) {
    const k = front(c).toLowerCase();
    m.set(k, (m.get(k) || 0) + n);
  }
  return m;
};
const bySig = new Map();
for (const d of decks) {
  const s = sig(d.main, d.side);
  if (!bySig.has(s)) bySig.set(s, []);
  bySig.get(s).push(d);
}
let matched = 0;
for (const c of cut?.decks || []) {
  const pool = (bySig.get(sig(toMap(c.main), toMap(c.side))) || []).filter((d) => d.place == null);
  // Prefer a twin filed under the same archetype name.
  pool.sort((a, b) => (a.archetype !== c.archetype) - (b.archetype !== c.archetype));
  const d = pool[0];
  if (!d) { console.warn(`  no CSV matches ${cut.cut || 'cut'} place ${c.place} (${c.player}, ${c.archetype})`); continue; }
  Object.assign(d, { place: c.place, top8: !!c.top8, player: c.player });
  if (c.archetype !== d.archetype) d.cutArchetype = c.archetype;
  matched++;
}
if (cut) console.log(`Matched ${matched} of ${cut.decks.length} ${cut.cut || 'cut'} decklists.`);

// Write the event file.
const name = (k) => canonical.get(k);
const usedTypes = {};
const out = {
  event: meta.event,
  format: meta.format,
  cut: meta.cut,
  field: meta.field,
  source: meta.source,
  notes: meta.notes,
  archetypeGroups: meta.archetypeGroups,
  miscArchetypes: meta.miscArchetypes,
  cardTypes: usedTypes,
  decks: decks.map((d) => {
    for (const k of d.main.keys()) usedTypes[name(k)] = types[name(k)] || 'Other';
    const list = (m) => [...m].map(([k, n]) => [name(k), n]);
    return {
      id: d.id,
      archetype: d.archetype,
      ...(d.place != null && { place: d.place, top8: d.top8, player: d.player }),
      ...(d.cutArchetype && { cutArchetype: d.cutArchetype }),
      ...(d.filedAs && { filedAs: d.filedAs }),
      main: list(d.main),
      side: list(d.side),
    };
  }),
};
out.cardTypes = Object.fromEntries(Object.entries(usedTypes).sort());
for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
fs.writeFileSync(args.out, `${JSON.stringify(out)}\n`);
console.log(`Wrote ${args.out} (${(fs.statSync(args.out).size / 1024).toFixed(0)} KB).`);
