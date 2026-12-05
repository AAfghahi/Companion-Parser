import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { loadEvent } from '../data/events';
import {
  archetypeColour, autoNotes, cardRows, deckSize, finishLabel, findArchetypes, lastName, nearest,
  overlap, overviewRows, placeLabel, prepareEvent, slugify, typeColumns, typeCount,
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

  return (
    <div className="meta">
      <header>
        <div className="container">
          <h1>{ev.title}: what the {ev.cut} played</h1>
          <p className="subtitle">
            {ev.stats.archetypes} archetypes made the cut. Type any archetype into the box to add a tab that
            compares every list of that deck card by card, or click a name in the overview.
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
            <>No archetype called “{msg.none}” in this {ev.cut}. Pick one from the list as you type.</>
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
          Places follow the order on the source page. The Top 8 are listed without a final ranking, so they
          show as “Top 8”. Tabs you open are remembered in this browser.
        </p>
      </footer>
    </div>
  );
}

function Overview({ ev }) {
  const rows = useMemo(() => overviewRows(ev), [ev]);
  const s = ev.stats;
  return (
    <section aria-labelledby="ov-h">
      <div className="kpis">
        <div className="kpi"><b>{s.decklists}</b><span>decklists</span></div>
        <div className="kpi"><b>{s.archetypes}</b><span>distinct archetypes</span></div>
        <div className="kpi"><b>{s.singletons}</b><span>archetypes with only one copy</span></div>
        <div className="kpi">
          <b>{s.top8Archetypes} of {s.top8Slots}</b>
          <span>Top 8 slots went to different archetypes</span>
        </div>
      </div>
      <h2 id="ov-h">Archetype count in the {ev.cut}</h2>
      <div className="legend">
        <span><i className="sw sw-t8" />had a Top 8 finish</span>
        <span><i className="sw sw-no" />no Top 8</span>
        <span>Click a name to open its tab</span>
      </div>
      <ul className="bars">
        {rows.map((r) => (
          <li className="bar" key={r.name}>
            <Link className="nm" to={{ search: `?a=${slugify(r.name)}` }}>{r.name}</Link>
            <span className="tr" aria-hidden="true">
              <span className={`fl${r.top8 ? ' t8' : ''}`} style={{ width: `${(r.copies / s.maxCopies) * 100}%` }}>
                {r.copies}
              </span>
            </span>
            <span className="pl">
              <span className="sr-only">{r.copies} {r.copies === 1 ? 'copy' : 'copies'}, </span>
              {r.best} · {r.share.toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ArchetypePanel({ ev, name }) {
  const ds = ev.byArch[name];
  const tc = archetypeColour(name);
  const one = ds.length === 1;
  const finishes = ds.map(finishLabel);
  const curated = ev.curated[name];
  const listedAs = [...new Set(ds.map((d) => d.listedAs))];
  const combined = listedAs.length > 1 || listedAs[0] !== name;

  return (
    <section className="arch" style={{ '--tc': tc }} aria-labelledby="arch-h">
      <div className="hero">
        <h2 id="arch-h">{name}</h2>
        <p className="sub">
          {one ? `One list, finishing ${finishes[0]}.` : `${ds.length} lists. Finishes: ${finishes.join(', ')}.`}
          {combined && ` Combines the source page’s ${listedAs.join(' and ')}.`}
        </p>
        <div className="chips">
          {ds.map((d) => (
            <span className="chip" key={d.place}>
              <b>{placeLabel(d)}</b> {d.player}
              {combined && <span className="chip-as"> · {d.listedAs}</span>}
            </span>
          ))}
        </div>
      </div>

      {one ? (
        <div className="stat">
          <span className="big">1</span>
          <p>
            Only one player brought this archetype, so there is nothing to compare within it. The full list is
            below, with the closest lists from other archetypes.
          </p>
        </div>
      ) : curated ? (
        // Hand-written notes from <slug>.notes.json, a file in this repo: trusted HTML.
        <div className="curated" dangerouslySetInnerHTML={{ __html: curated }} />
      ) : (
        <AutoNotes ev={ev} ds={ds} />
      )}

      {!one && <DeckShape ds={ds} />}
      {ds.length >= 3 && <Similarity ds={ds} />}
      <CardGrid ev={ev} ds={ds} />
      <Nearest ev={ev} name={name} ds={ds} />
    </section>
  );
}

const joinList = (a) => (a.length ? a.join(', ') : 'none');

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
      <li key={`only-${x.deck.place}`}>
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

function DeckShape({ ds }) {
  const kinds = typeColumns(ds);
  return (
    <div className="sec">
      <h3>Deck shape</h3>
      <div className="scroll" tabIndex={0} role="region" aria-label="Deck shape table">
        <table className="g">
          <thead>
            <tr>
              <th scope="col">List</th>
              {kinds.map((k) => <th scope="col" key={k}>{k}</th>)}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {ds.map((d) => (
              <tr key={d.place}>
                <th scope="row" className="nm">{placeLabel(d)} {d.player}</th>
                {kinds.map((k) => <td className="c" key={k}>{typeCount(d, k) || '–'}</td>)}
                <td className="c">{deckSize(d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Similarity({ ds }) {
  const lab = (d) => `${placeLabel(d)} ${lastName(d.player)}`;
  const size = Math.min(...ds.map(deckSize));
  return (
    <div className="sec">
      <h3>How alike each pair is</h3>
      <p className="key">Main-deck cards in common. Snow and regular basics count as the same.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Pairwise similarity table">
        <table className="g">
          <thead>
            <tr>
              <td />
              {ds.map((d) => <th scope="col" key={d.place}>{lab(d)}</th>)}
            </tr>
          </thead>
          <tbody>
            {ds.map((a, i) => (
              <tr key={a.place}>
                <th scope="row" className="nm">{lab(a)}</th>
                {ds.map((b, j) => {
                  if (i === j) return <td className="c" key={b.place}><span className="dash">–</span></td>;
                  const v = overlap(a, b);
                  const pct = Math.max(0, ((v - 0.58 * size) / (0.42 * size)) * 85);
                  return (
                    <td className="c" key={b.place}>
                      <span style={{
                        background: `color-mix(in srgb, var(--tc) ${pct}%, transparent)`,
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

function CardGrid({ ev, ds }) {
  const [mode, setMode] = useState('all');
  const one = ds.length === 1;
  const zones = useMemo(
    () => [['main', cardRows(ev, ds, 'main')], ['side', cardRows(ev, ds, 'side')]],
    [ev, ds],
  );
  const cols = ds.length + (one ? 1 : 2);

  const body = [];
  for (const [zone, rows] of zones) {
    let group = null;
    for (const r of rows) {
      if (mode === 'diff' && r.status === 'Locked') continue;
      if (r.kind !== group) {
        group = r.kind;
        body.push(
          <tr className="grp" key={`${zone}-g-${group}`}>
            <td colSpan={cols}>{zone === 'main' ? `Main deck · ${group}` : 'Sideboard'}</td>
          </tr>,
        );
      }
      const mx = Math.max(4, ...r.v);
      body.push(
        <tr key={`${zone}-${r.key}`}>
          <th scope="row" className="nm">{r.label}</th>
          {r.v.map((v, i) => {
            const snow = r.printed[i] && r.printed[i] !== r.key;
            return (
              <td className="c" key={ds[i].place}>
                {v ? (
                  <span style={{
                    background: `color-mix(in srgb, var(--tc) ${20 + (v / mx) * 60}%, transparent)`,
                    color: v / mx > 0.6 ? '#fff' : undefined,
                  }}
                  >
                    {v}
                    {snow && <><span aria-hidden="true" title={r.printed[i]}>❄</span><span className="sr-only"> {r.printed[i]}</span></>}
                  </span>
                ) : (
                  <span className="dash" aria-label="none">–</span>
                )}
              </td>
            );
          })}
          {!one && <td><span className={`st ${r.status.split(' ')[0]}`}>{r.status}</span></td>}
        </tr>,
      );
    }
  }

  return (
    <div className="sec">
      <div className="gridhead">
        <h3>{one ? 'Decklist' : 'Every card, side by side'}</h3>
        {!one && (
          <div className="seg" role="group" aria-label="Rows to show">
            <button type="button" aria-pressed={mode === 'all'} onClick={() => setMode('all')}>All cards</button>
            <button type="button" aria-pressed={mode === 'diff'} onClick={() => setMode('diff')}>Differences only</button>
          </div>
        )}
      </div>
      {!one && (
        <p className="key">
          Locked: same count in every list. Flex: in every list, counts differ. Some / Only one: missing from at
          least one list. ❄ marks a snow-covered basic.
        </p>
      )}
      <div className="scroll" tabIndex={0} role="region" aria-label="Card by card table">
        <table className="g">
          <thead>
            <tr>
              <th scope="col">Card</th>
              {ds.map((d) => (
                <th scope="col" key={d.place}>{placeLabel(d)}<br />{lastName(d.player)}</th>
              ))}
              {!one && <th scope="col" className="stcol">Status</th>}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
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
              {t.deck.archetype}: {placeLabel(t.deck)} {t.deck.player}
            </Link>
          </li>
        ))}
      </ul>
      <p className="key">Most main-deck cards in common with any list here. Click to open that archetype.</p>
    </div>
  );
}
