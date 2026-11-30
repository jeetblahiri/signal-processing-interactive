import { useState } from 'react';
import { Search, ChevronDown, ChevronUp, LibraryBig, FileInput, Plus, X } from 'lucide-react';
import { catalog, WaveGlyph } from './catalog';
import { families, signalGuide } from '../../lib/curriculum/signal-guide';
import type { Generator } from '../../lib/signal-engine/types';

const featured: Generator[] = [
  'sine',
  'cosine',
  'squareWave',
  'sawtooth',
  'impulse',
  'step',
  'chirp',
  'twoTone',
  'wavePacket',
  'hann',
];
export default function Library({
  add,
  addComplex,
  openImport,
}: {
  add: (g: Generator) => void;
  addComplex: () => void;
  openImport: () => void;
}) {
  const [query, setQuery] = useState(''),
    [family, setFamily] = useState('All families'),
    [more, setMore] = useState(false);
  const text = query.trim().toLowerCase(),
    filtering = Boolean(text) || family !== 'All families';
  const filtered = catalog.filter(
    (c) =>
      (family === 'All families' || signalGuide[c.id].family === family) &&
      [c.label, c.id, signalGuide[c.id].aliases].join(' ').toLowerCase().includes(text),
  );
  const displayed =
    filtering || more ? filtered : featured.map((id) => catalog.find((item) => item.id === id)!);
  const complex =
    (filtering || more) &&
    (family === 'All families' || family === 'Oscillators') &&
    'complex exponential phasor real imaginary'.includes(text);
  return (
    <aside className="panel library">
      <header className="panel-head">
        <div className="head-icon">
          <LibraryBig size={17} />
        </div>
        <h2>Signal library</h2>
      </header>
      <div className="library-body">
        <div className="generator-search">
          <Search size={15} />
          <input
            aria-label="Search generators"
            placeholder="Find a signal…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              className="icon-btn"
              aria-label="Clear generator search"
              onClick={() => setQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <label className="family-filter">
          <span className="visually-hidden">Generator family</span>
          <select value={family} onChange={(e) => setFamily(e.target.value)}>
            <option>All families</option>
            {families.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <div className={'generator-grid' + (filtering || more ? ' expanded' : '')}>
          {displayed.map((c) => (
            <button
              key={c.id}
              className="generator"
              aria-label={'Add ' + c.label + ' signal'}
              title={c.label + '. ' + signalGuide[c.id].description}
              onClick={() => add(c.id)}
            >
              <Plus className="tile-add" size={12} />
              <WaveGlyph generator={c.id} />
              <span>{c.label}</span>
            </button>
          ))}
          {complex && (
            <button
              className="generator"
              aria-label="Add complex exponential projections"
              title="Add real and imaginary projections"
              onClick={addComplex}
            >
              <Plus className="tile-add" size={12} />
              <WaveGlyph generator="cosine" />
              <span>Complex exp.</span>
            </button>
          )}
        </div>
        {!displayed.length && !complex && (
          <p className="empty-note">
            No generators match.{' '}
            <button
              className="text-btn"
              onClick={() => {
                setQuery('');
                setFamily('All families');
              }}
            >
              Clear filters
            </button>
          </p>
        )}
        {!filtering && (
          <button className="more-btn" onClick={() => setMore(!more)} aria-expanded={more}>
            {more ? 'Fewer generators' : 'More generators'}
            {more ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        )}
        <button className="import-samples-button" onClick={openImport}>
          <FileInput size={15} />
          Import samples
        </button>
      </div>
    </aside>
  );
}
