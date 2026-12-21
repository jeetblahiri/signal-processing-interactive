'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import {
  buildSearchIndex,
  kindLabels,
  prepareIndex,
  search,
  type SearchIndex,
  type SearchTarget,
} from '../../lib/curriculum/search';
import './command-palette.css';

let cached: SearchIndex | null = null;
const index = () => (cached ??= prepareIndex(buildSearchIndex()));

/**
 * The Cmd/Ctrl + K knowledge search. A combobox filters the course, glossary, signal
 * library and examples as you type; the highlighted result's definition shows inline,
 * and Enter goes to it.
 */
export default function CommandPalette({
  close,
  run,
}: {
  close: () => void;
  run: (target: SearchTarget) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(''),
    [active, setActive] = useState(0);
  const results = useMemo(() => search(index(), query), [query]);
  const current = results[Math.min(active, results.length - 1)];
  useEffect(() => {
    const d = dialog.current;
    const prior = document.activeElement as HTMLElement | null;
    d?.showModal();
    return () => {
      d?.close();
      prior?.focus?.();
    };
  }, []);
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [active, results]);
  const choose = (i: number) => {
    const r = results[i];
    if (r) run(r.entry.target);
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const last = results.length - 1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (last < 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (Math.min(a, last) + step + last + 1) % (last + 1));
    } else if (e.key === 'Home' && e.ctrlKey) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && e.ctrlKey) {
      e.preventDefault();
      setActive(Math.max(0, last));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(Math.min(active, last));
    }
  };
  const optionId = (i: number) => 'palette-option-' + i;
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Search Phaseform"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="palette-search">
        <Search size={17} aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-label="Search lessons, terms, signals and examples"
          aria-expanded={results.length > 0}
          aria-controls="palette-results"
          aria-autocomplete="list"
          aria-activedescendant={current ? optionId(results.indexOf(current)) : undefined}
          placeholder="Search lessons, terms, signals and examples…"
          value={query}
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={keys}
        />
        <button className="icon-btn" aria-label="Close search" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="palette-body">
        {results.length ? (
          <ul
            ref={list}
            id="palette-results"
            role="listbox"
            aria-label={query.trim() ? results.length + ' results' : 'Suggestions'}
            className="palette-results"
          >
            {results.map((r, i) => (
              <li
                key={r.entry.id}
                id={optionId(i)}
                role="option"
                aria-selected={r === current}
                className={'palette-option kind-' + r.entry.kind}
                onMouseMove={() => i !== active && setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
              >
                <span className="palette-kind">{kindLabels[r.entry.kind]}</span>
                <span className="palette-title">{r.entry.title}</span>
                <span className="palette-context">{r.entry.context}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="palette-empty" role="status">
            Nothing matches “{query.trim()}”. Try a term such as aliasing, a lesson such as Z-transform,
            or a signal such as chirp.
          </p>
        )}
        {current && (
          <aside className="palette-detail" aria-live="polite" aria-label="Selected result">
            <small>
              {kindLabels[current.entry.kind]} · {current.entry.context}
            </small>
            <h3>{current.entry.title}</h3>
            <p>{current.entry.detail}</p>
            <button type="button" className="palette-go" onClick={() => run(current.entry.target)}>
              {current.entry.action}
              <CornerDownLeft size={14} aria-hidden="true" />
            </button>
          </aside>
        )}
      </div>
      <footer className="palette-keys" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>Enter</kbd> open
        </span>
        <span>
          <kbd>Esc</kbd> close
        </span>
      </footer>
    </dialog>
  );
}
