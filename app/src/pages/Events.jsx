import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listEvents } from '../data/events';
import '../styles/pages.css';
import '../styles/eventMeta.css';

export default function Events() {
  const [events, setEvents] = useState(null);

  useEffect(() => {
    let live = true;
    listEvents()
      .then((list) => { if (live) setEvents(list); })
      .catch((err) => { console.error('Failed to list events', err); if (live) setEvents([]); });
    return () => { live = false; };
  }, []);

  return (
    <div className="meta">
      <header>
        <div className="container">
          <h1>Events</h1>
          <p className="subtitle">Metagame breakdowns: every archetype, compared list by list.</p>
        </div>
      </header>
      <div className="container">
        {!events && <p className="meta-msg">Loading events…</p>}
        {events && events.length === 0 && <p className="meta-msg">No events yet.</p>}
        {events && events.length > 0 && (
          <ul className="near">
            {events.map((e) => (
              <li key={e.slug}>
                <Link to={`/events/${e.slug}`}>
                  <b>{e.title}</b>
                  {e.cut ? `${e.cut} metagame` : 'Metagame'} · {e.decks} decklists
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
