'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Expand,
  Shrink,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { presentationStep, type Step } from '../../lib/curriculum/presentation';
import './presentation.css';

/**
 * How much to enlarge a plot's text, lines and markers. Plots divide their measured size by
 * this and let the SVG viewBox scale everything back up.
 */
const PlotScaleContext = createContext(1);
export const PlotScale = PlotScaleContext.Provider;
export const usePlotScale = () => useContext(PlotScaleContext);
export const PRESENTING_SCALE = 1.6;

/** Arrow stepping while presenting. Focused fields, sliders and open dialogs keep their keys. */
export function usePresentationKeys(active: boolean, step: (s: Step) => void, exit: () => void) {
  const latest = useRef({ step, exit });
  useEffect(() => {
    latest.current = { step, exit };
  });
  useEffect(() => {
    if (!active) return;
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (document.querySelector('dialog[open], .wf-expanded')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        latest.current.exit();
        return;
      }
      const s = presentationStep(e.key);
      if (!s) return;
      const target = e.target as Element | null;
      // A clicker sends Page Up and Page Down, which no control here needs.
      if (e.key.startsWith('Arrow') && target?.closest?.('input,textarea,select,[contenteditable]'))
        return;
      e.preventDefault();
      latest.current.step(s);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [active]);
}

function FullScreenButton() {
  const [full, setFull] = useState(false),
    [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(Boolean(document.fullscreenEnabled));
    const update = () => setFull(Boolean(document.fullscreenElement));
    update();
    document.addEventListener('fullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);
  if (!supported) return null;
  return (
    <button
      type="button"
      className="button"
      onClick={() => {
        // A refusal leaves the page as it is, which still works for presenting.
        if (full) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
      }}
    >
      {full ? <Shrink size={17} /> : <Expand size={17} />}
      <span>{full ? 'Leave full screen' : 'Full screen'}</span>
    </button>
  );
}

export function PresentationBar({
  title,
  position,
  step,
  exit,
  vertical,
  controls,
}: {
  title: string;
  /** Where the presenter is, such as "Slide 3 of 9". */
  position: string;
  step: (s: Step) => void;
  exit: () => void;
  /** What up and down change, such as "view" or "lesson". */
  vertical: string;
  controls?: { open: boolean; toggle: () => void };
}) {
  return (
    <header className="presentation-bar" aria-label="Presentation controls">
      <div className="presentation-title">
        <strong>{title}</strong>
        <span role="status">{position}</span>
      </div>
      <div className="presentation-steps" role="group" aria-label="Step through the presentation">
        <button
          type="button"
          className="icon-btn"
          aria-label="Back (left arrow)"
          title="Back (←)"
          onClick={() => step({ dx: -1, dy: 0 })}
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Forward (right arrow)"
          title="Forward (→)"
          onClick={() => step({ dx: 1, dy: 0 })}
        >
          <ChevronRight />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={'Previous ' + vertical + ' (up arrow)'}
          title={'Previous ' + vertical + ' (↑)'}
          onClick={() => step({ dx: 0, dy: -1 })}
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={'Next ' + vertical + ' (down arrow)'}
          title={'Next ' + vertical + ' (↓)'}
          onClick={() => step({ dx: 0, dy: 1 })}
        >
          <ChevronDown />
        </button>
      </div>
      <div className="presentation-actions">
        {controls && (
          <button
            type="button"
            className="button"
            aria-pressed={controls.open}
            onClick={controls.toggle}
          >
            <SlidersHorizontal size={17} />
            <span>Controls</span>
          </button>
        )}
        <FullScreenButton />
        <button type="button" className="button" title="End presentation (Esc)" onClick={exit}>
          <X size={17} />
          <span>End</span>
        </button>
      </div>
    </header>
  );
}
