import { useMemo, useState } from 'react';
import { Search, ArrowRight } from 'lucide-react';
import { searchGlossary } from '../../lib/curriculum/glossary';
import { lessons } from '../../lib/curriculum/lessons';
import { Modal } from '../studio/Modal';
import { MathText } from './MathText';
import './lesson-theory.css';

export function Glossary({
  close,
  openLesson,
}: {
  close: () => void;
  openLesson: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => searchGlossary(query), [query]);
  const title = (id: string) => lessons.find((l) => l.id === id)?.title ?? id;
  return (
    <Modal title="Signal processing glossary" onClose={close} wide>
      <div className="glossary">
        <label className="glossary-search">
          <Search size={15} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            aria-label="Search the glossary"
            placeholder="Search terms, e.g. aliasing, pole, leakage"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p className="muted glossary-count" role="status">
          {entries.length} {entries.length === 1 ? 'term' : 'terms'}
        </p>
        {entries.length ? (
          <dl className="glossary-list">
            {entries.map((entry) => (
              <div key={entry.term}>
                <dt>{entry.term}</dt>
                <dd>
                  <MathText text={entry.definition} />
                  <button
                    className="text-btn"
                    type="button"
                    onClick={() => openLesson(entry.lesson)}
                  >
                    Lesson: {title(entry.lesson)}
                    <ArrowRight size={13} />
                  </button>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="glossary-empty">No terms match “{query}”. Try a shorter word.</p>
        )}
      </div>
    </Modal>
  );
}
