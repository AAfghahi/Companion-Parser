import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { loadEvent } from '../data/events';
import {
  aggregateDeck, aggregateRows, archetypeColour, deckText, autoNotes, deckLabel, deckSize, fieldNotes, finishLabel, findArchetypes,
  fmtNum, fmtPct, lastName, nearest, overlap, overviewRows, pct, placeLabel, prepareEvent, shapeOf, slugify,
} from '../utils/metaAnalysis';
import '../styles/pages.css';
import '../styles/eventMeta.css';

export default function EventMeta() {
  const { slug } = useParams();
  const [state, setState] = useState({ slug: null });

  useEffect(() => {
    let live = true;
    loadEvent(slug)
      .then((res) => {
        if (!live) return;
        setState(res ? { slug, status: 'ready', ev: prepareEvent(res.data, res.notes) } : { slug, status: 'missing' });
      })
      .catch((err) => {
        console.error('Failed to load event', err);
        if (live) setState({ slug, status: 'error' });
      });
    return () => { live = false; };
  }, [slug]);

  const status = state.slug === slug ? state.status : 'loading';
  if (status !== 'ready') {
    return (
      <div className="container meta">
        <p className="meta-msg">
          {status === 'loading' && 'Loading decklists…'}
          {status === 'missing' && <>No event called “{slug}”. <Link to="/events">See all events</Link>.</>}
          {status === 'error' && 'The decklists could not be loaded. Try reloading the page.'}
        </p>
      </div>
    );
  }
  return <MetaGuide key={slug} slug={slug} ev={state.ev} />;
}

function readTabs(key, ev) {
  let v;
  try { v = JSON.parse(localStorage.getItem(key)); } catch { /* storage unavailable */ }
  if (!Array.isArray(v)) v = Object.keys(ev.curated);
  v = v.map((a) => ev.aliases[a] || a);
  return v.filter((a, i) => ev.byArch[a] && v.indexOf(a) === i);
}

function MetaGuide({ slug, ev }) {
  const storageKey = `meta-tabs:${slug}`;
  const [params, setParams] = useSearchParams();
  const current = ev.slugs[params.get('a')] || null;
  const [saved, setOpen] = useState(() => readTabs(storageKey, ev));
  // A tab opened by link, search or URL joins the open tabs.
  const open = current && !saved.includes(current) ? [...saved, current] : saved;
  const openKey = JSON.stringify(open);
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState(null);
  const anchor = useRef(null);
  const first = useRef(true);

  useEffect(() => {
    try { localStorage.setItem(storageKey, openKey); } catch { /* storage unavailable */ }
  }, [openKey, storageKey]);

  // Unknown ?a= value: fall back to the overview.
  useEffect(() => {
    if (params.get('a') && !current) setParams({}, { replace: true });
  }, [params, current, setParams]);

  // Keep the tab row in view when switching tabs from further down the page.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const top = anchor.current ? anchor.current.getBoundingClientRect().top + window.scrollY : 0;
    if (window.scrollY > top) window.scrollTo(0, top);
  }, [current]);

  useEffect(() => {
    const prev = document.title;
    document.title = `${ev.title} meta · Colorado Pauper`;
    return () => { document.title = prev; };
  }, [ev.title]);

  const go = (name) => {
    setMsg(null);
    setParams(name ? { a: slugify(name) } : {});
  };

  const close = (name) => {
    setOpen(open.filter((x) => x !== name));
    if (name === current) go(null);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    const hits = findArchetypes(query, ev.names, ev.aliases);
    if (hits.length === 1) { setQuery(''); go(hits[0]); }
    else if (hits.length > 1) setMsg({ hits });
    else setMsg({ none: query.trim() });
  };

  const listId = `archs-${slug}`;
  const s = ev.stats;

  return (
    <div className="meta">
      <header>
        <div className="container">
          <h1>{ev.title}: {ev.hasField ? 'what the field played' : `what the ${ev.cut} played`}</h1>
          <p className="subtitle">
            {ev.hasField
              ? `${fmtNum(s.decklists)} ${ev.field ? `${ev.field} ` : ''}decklists in ${s.archetypes} archetypes. The ${s.cutSize} that made the ${ev.cut} are marked ★. `
              : `${s.archetypes} archetypes made the cut. `}
            Type any archetype into the box to add a tab that lines up every list of that deck card by card, or
            click a name in the overview.
          </p>
        </div>
      </header>

      <div ref={anchor} />
      <nav className="meta-tabs" aria-label={`${ev.title} sections`}>
        <div className="container meta-tabs-in">
          <ul className="meta-tablist">
            <li className={`meta-tab${current ? '' : ' on'}`} style={{ '--tc': 'var(--text-primary)' }}>
              <Link className="go" to={{ search: '' }} aria-current={current ? undefined : 'page'} onClick={() => setMsg(null)}>
                Overview
              </Link>
            </li>
            {open.map((a) => (
              <li key={a} className={`meta-tab${current === a ? ' on' : ''}`} style={{ '--tc': archetypeColour(a) }}>
                <Link
                  className="go"
                  to={{ search: `?a=${slugify(a)}` }}
                  aria-current={current === a ? 'page' : undefined}
                  onClick={() => setMsg(null)}
                >
                  {a}
                </Link>
                <button type="button" className="x" aria-label={`Close ${a} tab`} onClick={() => close(a)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <form className="meta-add" onSubmit={submit} autoComplete="off" role="search">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              list={listId}
              placeholder="Type an archetype, e.g. Bogles"
              aria-label="Archetype to add as a tab"
            />
            <datalist id={listId}>
              {ev.names.map((a) => <option key={a} value={a} />)}
            </datalist>
            <button type="submit">Add tab</button>
          </form>
        </div>
        <div className="container meta-status" role="status">
          {msg?.hits && (
            <>
              Several archetypes match:{' '}
              {msg.hits.map((a) => (
                <button type="button" key={a} onClick={() => { setQuery(''); go(a); }}>{a}</button>
              ))}
            </>
          )}
          {msg?.none !== undefined && (
            <>No archetype called “{msg.none}” at this event. Pick one from the list as you type.</>
          )}
        </div>
      </nav>

      <main className="container meta-main">
        {current ? <ArchetypePanel key={current} ev={ev} name={current} /> : <Overview ev={ev} />}
      </main>

      <footer className="container meta-foot">
        {ev.source && (
          <p>
            Decklists: <a href={ev.source} target="_blank" rel="noopener noreferrer">{ev.sourceHost || ev.source}</a>
          </p>
        )}
        <p>
          {ev.cut} places follow the order on the source page. The Top 8 are listed without a final ranking, so
          they show as “Top 8”. Tabs you open are remembered in this browser.
        </p>
      </footer>
    </div>
  );
}

const SORTS = {
  copies: (a, b) => b.copies - a.copies || a.order - b.order,
  cut: (a, b) => b.cut - a.cut || a.bestPlace - b.bestPlace || a.order - b.order,
  conversion: (a, b) => b.conversion - a.conversion || b.cut - a.cut || a.order - b.order,
  best: (a, b) => a.bestPlace - b.bestPlace || b.cut - a.cut || a.order - b.order,
  name: (a, b) => a.name.localeCompare(b.name),
};

function Overview({ ev }) {
  const base = useMemo(() => overviewRows(ev), [ev]);
  const [sort, setSort] = useState('copies');
  const rows = useMemo(() => [...base].sort(SORTS[sort]), [base, sort]);
  const s = ev.stats;
  const field = ev.hasField;

  const asc = (k) => k === 'name' || k === 'best';
  const sortHead = (k, label, className) => (
    <th scope="col" className={className} aria-sort={sort === k ? (asc(k) ? 'ascending' : 'descending') : undefined}>
      <button type="button" className={`sorter${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>
        {label}
        <span aria-hidden="true">{sort === k ? (asc(k) ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  );

  return (
    <section aria-labelledby="ov-h">
      <div className="kpis">
        <div className="kpi"><b>{fmtNum(s.decklists)}</b><span>{ev.field ? `${ev.field} ` : ''}decklists</span></div>
        <div className="kpi"><b>{s.archetypes}</b><span>distinct archetypes</span></div>
        {field ? (
          <div className="kpi">
            <b>{s.cutArchetypes}</b>
            <span>archetypes put a deck in the {ev.cut}</span>
          </div>
        ) : (
          <div className="kpi"><b>{s.singletons}</b><span>archetypes with only one copy</span></div>
        )}
        <div className="kpi">
          <b>{s.top8Archetypes} of {s.top8Slots}</b>
          <span>Top 8 slots went to different archetypes</span>
        </div>
      </div>
      <h2 id="ov-h">{field ? 'Archetypes in the field' : `Archetype count in the ${ev.cut}`}</h2>
      <div className="legend">
        {field ? (
          <>
            <span><i className="sw sw-no" />decks in the field</span>
            <span><i className="sw sw-t8" />made the {ev.cut}</span>
            <span>Conversion: share of an archetype’s decks that made the {ev.cut}. Click a heading to sort, a name to open its tab.</span>
          </>
        ) : (
          <>
            <span><i className="sw sw-t8" />had a Top 8 finish</span>
            <span><i className="sw sw-no" />no Top 8</span>
            <span>Click a name to open its tab</span>
          </>
        )}
      </div>
      <div className="scroll ov-scroll" tabIndex={0} role="region" aria-label="Archetypes table">
        <table className="g ov">
          <thead>
            <tr>
              {sortHead('name', 'Archetype', 'ov-name')}
              {sortHead('copies', 'Decks', 'ov-bar')}
              <th scope="col" className="num">Share</th>
              {field && sortHead('cut', ev.cut, 'num')}
              {field && sortHead('conversion', 'Conversion', 'num')}
              {sortHead('best', 'Best', 'num')}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row" className="ov-name">
                  <Link className="nm" to={{ search: `?a=${slugify(r.name)}` }}>{r.name}</Link>
                </th>
                <td className="ov-bar">
                  <span className="tr" aria-hidden="true">
                    <span className={`fl${!field && r.top8 ? ' t8' : ''}`} style={{ width: `${(r.copies / s.maxCopies) * 100}%` }}>
                      {field && r.cut > 0 && <span className="fl-cut" style={{ width: `${(r.cut / r.copies) * 100}%` }} />}
                    </span>
                  </span>
                  <span className="ov-n">{r.copies}</span>
                </td>
                <td className="num">{fmtPct(r.share)}</td>
                {field && <td className="num">{r.cut || '–'}</td>}
                {field && <td className="num">{r.cut ? fmtPct(r.conversion) : '–'}</td>}
                <td className="num">{r.best}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ArchetypePanel({ ev, name }) {
  const ds = ev.byArch[name];
  const cut = ds.filter((d) => d.madeCut);
  const tc = archetypeColour(name);
  const N = ds.length;
  const curated = ev.curated[name];
  const listedAs = [...new Set(ds.map((d) => d.listedAs))];
  const combined = listedAs.length > 1 || listedAs[0] !== name;
  const hasRest = cut.length < N;

  let sub;
  if (!ev.hasField) {
    const f = ds.map(finishLabel);
    sub = N === 1 ? `One list, finishing ${f[0]}.` : `${N} lists. Finishes: ${f.join(', ')}.`;
  } else {
    sub = `${N === 1 ? 'One deck' : `${fmtNum(N)} decks`} in the field (${fmtPct(pct(N, ev.decks.length))}). `;
    sub += cut.length
      ? `${cut.length} made the ${ev.cut} (${fmtPct(pct(cut.length, N))} conversion): ${cut.map(finishLabel).join(', ')}.`
      : `None made the ${ev.cut}.`;
  }

  return (
    <section className="arch" style={{ '--tc': tc }} aria-labelledby="arch-h">
      <div className="hero">
        <h2 id="arch-h">{name}</h2>
        <p className="sub">
          {sub}
          {combined && ` Combines ${listedAs.join(' and ')}.`}
        </p>
        {cut.length > 0 && (
          <div className="chips">
            {cut.map((d) => (
              <span className="chip" key={d.key}>
                {ev.hasField && <span aria-hidden="true">★ </span>}
                <b>{placeLabel(d)}</b> {d.player}
                {d.cutArchetype && d.cutArchetype !== name && <span className="chip-as"> · listed as {d.cutArchetype}</span>}
              </span>
            ))}
          </div>
        )}
      </div>

      {N === 1 && (
        <div className="stat">
          <span className="big">1</span>
          <p>
            Only one player brought this archetype, so there is nothing to compare within it. The full list is
            below, with the closest lists from other archetypes.
          </p>
        </div>
      )}

      {N > 1 && <AggregateList ev={ev} ds={ds} misc={ev.misc.has(name)} />}

      {N > 1 && hasRest && (
        <>
          <h3 className="lbl">Across all {fmtNum(N)} lists</h3>
          <FieldNotes ev={ev} ds={ds} cutName={ev.cut} />
        </>
      )}

      {N > 1 && (curated || cut.length >= 2) && (
        <>
          {hasRest && <h3 className="lbl">The {cut.length} {ev.cut} lists</h3>}
          {curated
            // Hand-written notes from <slug>.notes.json, a file in this repo: trusted HTML.
            ? <div className="curated" dangerouslySetInnerHTML={{ __html: curated }} />
            : <AutoNotes ev={ev} ds={cut} />}
        </>
      )}

      {cut.length >= 3 && <Similarity ds={cut} cutName={ev.cut} hasField={ev.hasField} />}
      <AggregateGrid ev={ev} ds={ds} combined={combined} />
      <Nearest ev={ev} name={name} ds={ds} />
    </section>
  );
}

const fmt1 = (x) => (x < 0.05 ? '<0.1' : x.toFixed(1));

function AggregateList({ ev, ds, misc }) {
  const cut = useMemo(() => ds.filter((d) => d.madeCut), [ds]);
  const canScope = ev.hasField && cut.length >= 2 && cut.length < ds.length;
  const [scope, setScope] = useState('all');
  const [copied, setCopied] = useState('');
  const pool = scope === 'cut' ? cut : ds;
  const agg = useMemo(() => aggregateDeck(pool), [pool]);

  if (misc) {
    return (
      <div className="sec agg-list">
        <h3>Aggregate decklist</h3>
        <p className="key">This group collects unrelated decks, so there is no meaningful average list.</p>
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(deckText(agg));
      setCopied('Copied.');
    } catch {
      setCopied('Could not copy. Select the list and copy it instead.');
    }
  };
  const groups = ['Lands', 'Creatures', 'Other spells']
    .map((g) => ({ g, cards: agg.main.filter((c) => c.group === g) }))
    .filter((x) => x.cards.length);
  const line = (c) => (
    <li key={c.card}>
      <span className="q">{c.n}</span>
      <span className="cn">{c.card}</span>
      <span className="av" title={`Average ${c.avg.toFixed(2)} copies; in ${fmtPct(c.share)} of lists`}>
        avg {fmt1(c.avg)} · {fmtPct(c.share)}
      </span>
    </li>
  );

  return (
    <div className="sec agg-list">
      <div className="gridhead">
        <h3>Aggregate decklist</h3>
        <div className="agg-tools">
          {canScope && (
            <div className="seg" role="group" aria-label="Lists to average">
              <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
                All {fmtNum(ds.length)} lists
              </button>
              <button type="button" aria-pressed={scope === 'cut'} onClick={() => setScope('cut')}>
                {ev.cut} ({cut.length})
              </button>
            </div>
          )}
          <button type="button" className="copy" onClick={copy}>Copy list</button>
        </div>
      </div>
      <p className="key">
        The average of {fmtNum(agg.count)} lists. Each copy of a card is ranked by the share of lists that play at
        least that many, and the top {agg.mainSize} make the main deck, with lands kept to the average land count;
        the sideboard takes the top {agg.sideSize}. Beside each card: its average copies and share of lists playing it.
        {agg.tie && ' Some last slots were tied; ties go to the card with the higher average.'}
        <span className="copied" role="status"> {copied}</span>
      </p>
      <div className="agg-cols">
        <div>
          {groups.map(({ g, cards }) => (
            <div key={g}>
              <h4>{g} ({cards.reduce((s, c) => s + c.n, 0)})</h4>
              <ul className="dl">{cards.map(line)}</ul>
            </div>
          ))}
        </div>
        {agg.side.length > 0 && (
          <div>
            <h4>Sideboard ({agg.side.reduce((s, c) => s + c.n, 0)})</h4>
            <ul className="dl">{agg.side.map(line)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}

const joinList = (a) => (a.length ? a.join(', ') : 'none');
const capped = (a, n = 14) => (a.length > n ? `${a.slice(0, n).join(', ')}, and ${a.length - n} more` : joinList(a));

function FieldNotes({ ev, ds, cutName }) {
  const n = useMemo(() => fieldNotes(ev, ds), [ev, ds]);
  return (
    <>
      <div className="stat">
        <span className="big">{n.shared}/{n.minSize}</span>
        <p>
          main-deck cards are in every one of the {fmtNum(n.count)} lists at the same count or higher, counting
          snow and regular basics as the same.
        </p>
      </div>
      <div className="two">
        <div>
          <h3>The core</h3>
          <ul>
            <li><b>In every list:</b> {capped(n.inAll)}.</li>
            {n.most.length > 0 && <li><b>In half or more of the lists:</b> {capped(n.most)}.</li>}
            {n.sideMost.length > 0 && <li><b>Sideboard, in half or more:</b> {capped(n.sideMost)}.</li>}
            <li>
              <b>Lands:</b> {n.lands.avg} on average
              {n.lands.min !== n.lands.max ? ` (${n.lands.min}–${n.lands.max})` : ''}.
              {n.sizes && ` Deck sizes run ${n.sizes.min}–${n.sizes.max}.`}
            </li>
          </ul>
        </div>
        {(n.more.length > 0 || n.fewer.length > 0) && (
          <div>
            <h3>{cutName} lists vs the rest</h3>
            <ul>
              {n.more.length > 0 && <li><b>More of:</b> {joinList(n.more)}.</li>}
              {n.fewer.length > 0 && <li><b>Less of:</b> {joinList(n.fewer)}.</li>}
            </ul>
            <p className="key">
              Average copies per deck: the {n.cutCount} {cutName} lists vs the other {fmtNum(n.restCount)}. Only
              gaps of 0.75 copies or more are shown.
            </p>
          </div>
        )}
      </div>
      <p className="auto">Worked out automatically from the decklists.</p>
    </>
  );
}

function AutoNotes({ ev, ds }) {
  const n = useMemo(() => autoNotes(ev, ds), [ev, ds]);
  const split = [];
  if (n.mostButNotAll.length) {
    split.push(
      <li key="most">
        <b>Most but not all lists:</b>{' '}
        {n.mostButNotAll.map((x) => `${x.card} (missing from ${x.missing.join(', ')})`).join('; ')}.
      </li>,
    );
  }
  for (const x of n.onlyOne) {
    split.push(
      <li key={`only-${x.deck.key}`}>
        <b>Only {x.deck.player} ({placeLabel(x.deck)}):</b>{' '}
        {x.main.length ? `main ${joinList(x.main)}` : ''}
        {x.main.length && x.side.length ? '; ' : ''}
        {x.side.length ? `side ${joinList(x.side)}` : ''}.
      </li>,
    );
  }
  if (n.lands) split.push(<li key="lands"><b>Land counts:</b> {n.lands.join(', ')}.</li>);
  if (n.sizes) split.push(<li key="sizes"><b>Deck size:</b> {n.sizes.join(', ')}.</li>);

  return (
    <>
      <div className="stat">
        <span className="big">{n.shared}/{n.minSize}</span>
        <p>
          main-deck cards appear in all {n.count} lists at the same count or higher, counting snow and regular
          basics as the same.
        </p>
      </div>
      <div className="two">
        <div>
          <h3>What they share</h3>
          <ul>
            <li><b>Same count in every list:</b> {joinList(n.locked)}.</li>
            {n.flex.length > 0 && <li><b>In every list, count varies:</b> {joinList(n.flex)}.</li>}
            <li><b>Sideboard cards in every list:</b> {joinList(n.sideAll)}.</li>
          </ul>
        </div>
        <div>
          <h3>Where they split</h3>
          <ul>{split.length ? split : <li>The lists are identical.</li>}</ul>
        </div>
      </div>
      <p className="auto">Worked out automatically from the decklists.</p>
    </>
  );
}

function Similarity({ ds, cutName, hasField }) {
  const lab = (d) => `${placeLabel(d)} ${lastName(d.player)}`;
  const size = Math.min(...ds.map(deckSize));
  return (
    <div className="sec">
      <h3>How alike each pair is{hasField ? ` (${cutName} lists)` : ''}</h3>
      <p className="key">Main-deck cards in common. Snow and regular basics count as the same.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Pairwise similarity table">
        <table className="g">
          <thead>
            <tr>
              <td />
              {ds.map((d) => <th scope="col" key={d.key}>{lab(d)}</th>)}
            </tr>
          </thead>
          <tbody>
            {ds.map((a, i) => (
              <tr key={a.key}>
                <th scope="row" className="nm">{lab(a)}</th>
                {ds.map((b, j) => {
                  if (i === j) return <td className="c" key={b.key}><span className="dash">–</span></td>;
                  const v = overlap(a, b);
                  const p = Math.max(0, ((v - 0.58 * size) / (0.42 * size)) * 85);
                  return (
                    <td className="c" key={b.key}>
                      <span style={{
                        background: `color-mix(in srgb, var(--tc) ${p}%, transparent)`,
                        color: v >= 0.87 * size ? '#fff' : undefined,
                      }}
                      >
                        {v}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const fmtAvg = (x) => (x === 0 ? '0' : x < 0.05 ? '<0.1' : x >= 9.95 ? x.toFixed(0) : x.toFixed(1).replace(/\.0$/, ''));
const SUMMARY = ['Lands', 'Creatures', 'Other spells', 'Total'];

// Every list of an archetype side by side: a column per deck, the average and share per card,
// filters to keep decks with or without a card, and columns that can be hidden.
function AggregateGrid({ ev, ds, combined }) {
  const cutCount = ds.filter((d) => d.madeCut).length;
  const canScope = ev.hasField && cutCount > 0 && cutCount < ds.length;
  const [scope, setScope] = useState('all');
  const [filters, setFilters] = useState({}); // row key -> 'with' | 'without'
  const [hidden, setHidden] = useState([]); // deck keys

  const base = useMemo(() => (scope === 'cut' ? ds.filter((d) => d.madeCut) : ds), [ds, scope]);
  const filterList = Object.entries(filters);
  const shown = useMemo(() => base.filter((d) => {
    if (hidden.includes(d.key)) return false;
    for (const [key, f] of Object.entries(filters)) {
      const [zone, card] = [key.slice(0, 4), key.slice(5)];
      const n = (zone === 'main' ? d.mm : d.sm)[card] || 0;
      if (f === 'with' ? !n : n) return false;
    }
    return true;
  }), [base, hidden, filters]);
  const groups = useMemo(() => aggregateRows(ev, base, shown), [ev, base, shown]);
  const shapes = useMemo(() => shown.map(shapeOf), [shown]);
  const labels = useMemo(() => new Map(ds.map((d) => [d.key, deckLabel(d, combined)])), [ds, combined]);
  const one = ds.length === 1;

  const setFilter = (row, f) => setFilters((cur) => {
    const next = { ...cur };
    if (next[row.key] === f) delete next[row.key];
    else next[row.key] = f;
    return next;
  });
  const clearAll = () => { setFilters({}); setHidden([]); };
  const rowLabel = (key) => {
    for (const g of groups) for (const r of g.rows) if (r.key === key) return r.label;
    return key.slice(5);
  };
  const busy = filterList.length > 0 || hidden.length > 0;
  const cols = shown.length + 4;

  return (
    <div className="sec">
      <div className="gridhead">
        <h3>{one ? 'Decklist' : 'Every list, card by card'}</h3>
        {canScope && (
          <div className="seg" role="group" aria-label="Decks to include">
            <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
              All {fmtNum(ds.length)} decks
            </button>
            <button type="button" aria-pressed={scope === 'cut'} onClick={() => setScope('cut')}>
              {ev.cut} only ({cutCount})
            </button>
          </div>
        )}
      </div>
      {!one && (
        <p className="key">
          Avg: average copies per deck shown. Decks: share of the decks shown that play the card.
          {' '}✔ keeps only decks with a card, ✗ only decks without it. × hides a deck.
          {ev.hasField && ` ★ marks decks that made the ${ev.cut}.`} ❄ marks a snow-covered basic.
        </p>
      )}
      {!one && (
        <div className="agg-status" role="status">
          <span>Showing {fmtNum(shown.length)} of {fmtNum(base.length)} decks.</span>
          {filterList.map(([key, f]) => (
            <button type="button" className="fchip" key={key} onClick={() => setFilter({ key }, f)} aria-label={`Remove filter: ${f} ${rowLabel(key)}`}>
              {f === 'with' ? '✔ with' : '✗ without'} {rowLabel(key)}{key.startsWith('side') ? ' (side)' : ''} <span aria-hidden="true">×</span>
            </button>
          ))}
          {hidden.length > 0 && (
            <button type="button" className="fchip" onClick={() => setHidden([])}>
              Show {hidden.length} hidden {hidden.length === 1 ? 'deck' : 'decks'}
            </button>
          )}
          {busy && <button type="button" className="fchip clear" onClick={clearAll}>Clear all</button>}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="meta-msg">No deck matches these filters.</p>
      ) : (
        <div className="scroll agg-scroll" tabIndex={0} role="region" aria-label="Every list, card by card">
          <table className="g agg">
            <thead>
              <tr>
                <th scope="col" className="s1 cardh">Card</th>
                <th scope="col" className="s2"><span className="sr-only">Filter</span></th>
                <th scope="col" className="s3">Avg</th>
                <th scope="col" className="s4">Decks</th>
                {shown.map((d) => (
                  <th scope="col" key={d.key} className={`dk${d.madeCut && ev.hasField ? ' cutcol' : ''}`}>
                    <span className="vlab" title={d.madeCut ? `${placeLabel(d)} ${d.player}` : labels.get(d.key)}>
                      {d.madeCut && ev.hasField && <span aria-hidden="true">★ </span>}
                      {d.madeCut ? `${placeLabel(d)} ${lastName(d.player)}` : labels.get(d.key)}
                    </span>
                    {!one && (
                      <button
                        type="button"
                        className="hide"
                        aria-label={`Hide ${d.madeCut ? `${d.player} (${placeLabel(d)})` : labels.get(d.key)}`}
                        onClick={() => setHidden((h) => [...h, d.key])}
                      >
                        ×
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SUMMARY.map((k) => {
                const v = shapes.map((x) => x[k]);
                const a = v.reduce((s, x) => s + x, 0) / v.length;
                return (
                  <tr className={`sum${k === 'Total' ? ' tot' : ''}`} key={`sum-${k}`}>
                    <th scope="row" className="s1">{k}</th>
                    <td className="s2" />
                    <td className="s3 avg">{a.toFixed(1)}</td>
                    <td className="s4" />
                    {v.map((x, i) => <td className="c" key={shown[i].key}>{x || ''}</td>)}
                  </tr>
                );
              })}
              {groups.map((g) => {
                const rows = g.rows.filter((r) => r.n > 0 || filters[r.key]);
                if (!rows.length) return null;
                return [
                  <tr className="grp" key={`g-${g.group}`}>
                    <th scope="colgroup" className="s1" colSpan={4}>{g.group === 'Sideboard' ? 'Sideboard' : g.group}</th>
                    <td colSpan={cols - 4} />
                  </tr>,
                  ...rows.map((r) => {
                    const everywhere = r.n === shown.length;
                    const f = filters[r.key];
                    const mx = Math.max(4, ...r.v);
                    return (
                      <tr key={r.key}>
                        <th scope="row" className="s1 nm">{r.label}</th>
                        <td className="s2 flt">
                          {everywhere && !f && !one ? (
                            <span className="all" title="In every deck shown" aria-label="In every deck shown">✔</span>
                          ) : !one && (
                            <>
                              <button
                                type="button"
                                className={`fb yes${f === 'with' ? ' on' : ''}`}
                                aria-pressed={f === 'with'}
                                aria-label={`Only decks with ${r.label}${r.zone === 'side' ? ' in the sideboard' : ''}`}
                                onClick={() => setFilter(r, 'with')}
                              >
                                ✔
                              </button>
                              <button
                                type="button"
                                className={`fb no${f === 'without' ? ' on' : ''}`}
                                aria-pressed={f === 'without'}
                                aria-label={`Only decks without ${r.label}${r.zone === 'side' ? ' in the sideboard' : ''}`}
                                onClick={() => setFilter(r, 'without')}
                              >
                                ✗
                              </button>
                            </>
                          )}
                        </td>
                        <td className="s3 avg">{fmtAvg(r.avg)}</td>
                        <td className="s4 shr">{fmtPct(r.share)}</td>
                        {r.v.map((v, i) => {
                          const snow = r.printed[i] && r.printed[i] !== r.card;
                          return (
                            <td className={`c${shown[i].madeCut && ev.hasField ? ' cutcol' : ''}`} key={shown[i].key}>
                              {v ? (
                                <span style={{
                                  background: `color-mix(in srgb, var(--tc) ${20 + (v / mx) * 60}%, transparent)`,
                                  color: v / mx > 0.6 ? '#fff' : undefined,
                                }}
                                >
                                  {v}
                                  {snow && <><span aria-hidden="true" title={r.printed[i]}>❄</span><span className="sr-only"> {r.printed[i]}</span></>}
                                </span>
                              ) : null}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  }),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Nearest({ ev, name, ds }) {
  const top = useMemo(() => nearest(ev, name, ds), [ev, name, ds]);
  return (
    <div className="sec">
      <h3>Closest decks from other archetypes</h3>
      <ul className="near">
        {top.map((t) => (
          <li key={t.deck.archetype} style={{ '--tc': archetypeColour(t.deck.archetype) }}>
            <Link to={{ search: `?a=${slugify(t.deck.archetype)}` }}>
              <b>{t.v}/{deckSize(t.deck)}</b>
              {t.deck.archetype}: {t.deck.madeCut ? `${placeLabel(t.deck)} ${t.deck.player}` : `a ${ev.field || 'field'} list`}
            </Link>
          </li>
        ))}
      </ul>
      <p className="key">Most main-deck cards in common with any list here. Click to open that archetype.</p>
    </div>
  );
}
