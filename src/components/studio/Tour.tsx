import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import './onboarding.css';

type Step = { selector: string; title: string; body: string };
const steps: Step[] = [
  {
    selector: '.library',
    title: 'Signal library',
    body: 'Start here. Click a generator, such as a sine, a pulse, a chirp or noise, to add it to the experiment. Search by name or filter by family. Import samples brings in your own data.',
  },
  {
    selector: '.mobile-tools',
    title: 'Rack, library and inspector',
    body: 'On a small screen these three panels share one space. Use these tabs to switch between the signal rack, the signal library and the inspector.',
  },
  {
    selector: '.instrument-bar',
    title: 'Monitors and tools',
    body: 'Choose how to look at the selected signal: Waveform (time), Frequency (spectrum and spectrogram), Chain (step through transformations), Convolution (flip and slide) or Sampling (aliasing and reconstruction). Measure and Trace add exact readouts. Theory opens the matching lesson.',
  },
  {
    selector: '.studio-instrument',
    title: 'The monitor',
    body: 'Click to pin a reading, drag with the hand tool to pan, and use the zoom buttons or Ctrl + scroll to zoom. Play sweeps a cursor across the signal. Axes lets you type exact bounds.',
  },
  {
    selector: '.rack',
    title: 'Signal rack',
    body: 'Every signal, and every result of an operation, gets its own channel. Select a channel to edit it, use the eye to show or hide it, and use Compare to view two stages side by side.',
  },
  {
    selector: '.inspector',
    title: 'Inspector',
    body: 'Tune parameters with sliders or exact values. Open Operations to shift, reverse, scale, add, multiply or convolve. Read this signal explains what you are looking at in plain words.',
  },
  {
    selector: '.notebook',
    title: 'Workbench',
    body: 'See the equation for every node, the operation graph, the evidence behind each classification (symmetry, energy, periodicity) and the raw sample values.',
  },
  {
    selector: '.experiment-views',
    title: 'Examples and time domains',
    body: 'Open a ready-made investigation, such as beating tones or spectral leakage, or a real-world signal model such as a vowel, an ECG or a room echo. Switch between continuous and discrete time here too.',
  },
  {
    selector: 'nav[aria-label="Main navigation"] button:nth-child(3)',
    title: 'Learning lab',
    body: 'Nineteen guided lessons, from sinusoids to poles and zeros. Each one pairs the theory and key equations with a live experiment, guided steps and checks with feedback.',
  },
];

type Box = { top: number; left: number; width: number; height: number };
function visible(el: Element | null): el is HTMLElement {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function Tour({ close }: { close: () => void }) {
  const [index, setIndex] = useState(0),
    [box, setBox] = useState<Box | null>(null),
    [cardHeight, setCardHeight] = useState(240);
  const card = useRef<HTMLDivElement>(null),
    direction = useRef(1);
  const available = useCallback((i: number) => visible(document.querySelector(steps[i].selector)), []);
  const move = useCallback(
    (delta: number) => {
      direction.current = delta;
      let i = index + delta;
      while (i >= 0 && i < steps.length && !available(i)) i += delta;
      if (i < 0) return;
      if (i >= steps.length) close();
      else setIndex(i);
    },
    [index, available, close],
  );
  const measure = useCallback(() => {
    const el = document.querySelector(steps[index].selector);
    if (!visible(el)) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [index]);
  useLayoutEffect(() => {
    const el = document.querySelector(steps[index].selector);
    if (!visible(el)) {
      // Skip a step whose target is hidden at this screen size.
      let i = index + direction.current;
      while (i >= 0 && i < steps.length && !available(i)) i += direction.current;
      if (i >= 0 && i < steps.length) setIndex(i);
      else close();
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 40)
      el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? 'start' : 'center' });
    measure();
    card.current?.focus();
  }, [index, measure, available, close]);
  useLayoutEffect(() => {
    const h = card.current?.offsetHeight;
    if (h && Math.abs(h - cardHeight) > 2) setCardHeight(h);
  });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') move(1);
      else if (e.key === 'ArrowLeft') move(-1);
    };
    window.addEventListener('keydown', keys);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [close, move, measure]);
  const step = steps[index],
    pad = 6;
  const cardWidth = Math.min(340, window.innerWidth - 24);
  let cardStyle: CSSProperties = {
    width: cardWidth,
    left: (window.innerWidth - cardWidth) / 2,
    top: window.innerHeight / 2 - 100,
  };
  if (box) {
    const W = window.innerWidth,
      H = window.innerHeight,
      need = cardHeight + 24;
    const left = Math.min(Math.max(12, box.left), W - cardWidth - 12);
    const sideTop = Math.min(Math.max(12, box.top), H - cardHeight - 12);
    const below = box.top + box.height + pad + 12;
    const placements: (CSSProperties | null)[] = [
      H - below > need ? { left, top: below } : null,
      box.top - pad - 12 > need ? { left, bottom: H - box.top + pad + 12 } : null,
    ];
    const sides: (CSSProperties | null)[] = [
      box.left + box.width + cardWidth + 30 < W ? { left: box.left + box.width + 18, top: sideTop } : null,
      box.left - cardWidth - 30 > 0 ? { left: box.left - cardWidth - 18, top: sideTop } : null,
    ];
    // Tall panels read better with the card beside them.
    const ordered = box.height > H * 0.45 ? [...sides, ...placements] : [...placements, ...sides];
    cardStyle = { width: cardWidth, ...(ordered.find(Boolean) ?? { left, bottom: 16 }) };
  }
  const order = steps.map((_, i) => i).filter(available);
  const position = Math.max(0, order.indexOf(index));
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Studio tour">
      <div className="tour-backdrop" onClick={close} />
      {box && (
        <div
          className="tour-spot"
          style={{
            top: box.top - pad,
            left: box.left - pad,
            width: box.width + pad * 2,
            height: box.height + pad * 2,
          }}
        />
      )}
      <div className="tour-card" style={cardStyle} ref={card} tabIndex={-1}>
        <div className="tour-progress">
          <span>
            Step {position + 1} of {order.length}
          </span>
          <button className="icon-btn" aria-label="End tour" onClick={close}>
            <X size={15} />
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className="tour-dots" aria-hidden="true">
          {order.map((i) => (
            <i key={i} className={i === index ? 'on' : ''} />
          ))}
        </div>
        <div className="tour-actions">
          <button className="text-btn" onClick={close}>
            Skip tour
          </button>
          <span>
            <button className="button" disabled={position === 0} onClick={() => move(-1)}>
              <ArrowLeft size={15} />
              Back
            </button>
            <button className="primary" onClick={() => move(1)}>
              {position === order.length - 1 ? 'Finish' : 'Next'}
              {position < order.length - 1 && <ArrowRight size={15} />}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
