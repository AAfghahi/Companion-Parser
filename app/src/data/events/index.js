// Every event is one JSON file in this folder: <slug>.json (decklists) and, optionally,
// <slug>.notes.json ({ "notes": { "<Archetype>": "<html>" } }) with hand-written analysis.
// The slug in the file name becomes the URL: /#/events/<slug>.
// Build <slug>.json from a folder of per-archetype decklist CSVs (plus, optionally, the
// decklists that made the cut) with app/scripts/import-event.mjs; its inputs are kept in
// sources/<slug>/. Files in sources/ are not loaded by the site.
// Nothing here is in the main bundle: each file loads only when a page asks for it.

const loaders = import.meta.glob(['./*.json', '!./*.notes.json'], { import: 'default' });
const noteLoaders = import.meta.glob('./*.notes.json', { import: 'default' });

const slugOf = (path) => path.replace(/^\.\//, '').replace(/\.json$/, '');

export const EVENT_SLUGS = Object.keys(loaders).map(slugOf);

export async function listEvents() {
  const all = await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      const d = await load();
      return { slug: slugOf(path), title: d.event || slugOf(path), cut: d.cut || '', decks: d.decks?.length || 0 };
    }),
  );
  return all.sort((a, b) => a.title.localeCompare(b.title));
}

export async function loadEvent(slug) {
  const load = loaders[`./${slug}.json`];
  if (!load) return null;
  const loadNotes = noteLoaders[`./${slug}.notes.json`];
  const [data, notes] = await Promise.all([load(), loadNotes ? loadNotes() : null]);
  return { data, notes: notes?.notes || {} };
}
