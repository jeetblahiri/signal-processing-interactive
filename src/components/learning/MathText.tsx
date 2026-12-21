import type { ReactNode } from 'react';
import { parseSymbols, symbolLabels } from '../../lib/curriculum/symbols';
import { useSymbolFocus } from './SymbolFocus';

/**
 * Renders lightweight inline mathematics. `^{...}` and `_{...}` become superscripts and
 * subscripts, `^x` raises a single character, and `_abc` lowers a run of letters or digits.
 * Everything else is plain text, so Unicode symbols pass through unchanged.
 */
export function MathText({ text }: { text: string }) {
  const parts = parseSymbols(text);
  if (parts.length === 1 && !parts[0].tag) return <>{parse(text)}</>;
  return (
    <>
      {parts.map((part, i) =>
        part.tag ? (
          <Symbol key={i} tag={part.tag} text={part.text} />
        ) : (
          <span key={i}>{parse(part.text)}</span>
        ),
      )}
    </>
  );
}

const HIGHLIGHTS =
  '.wf-highlight, .pp-halo, .pole-plane svg[class*="focus-"], .lesson-chart.is-focused, .cv-plot.is-focused, .cv-trace-focus';

/** Once a pinned highlight renders, bring its plot on screen if it is not. */
function revealHighlight() {
  const mark = document.querySelector('#lesson-experiment')?.querySelector(HIGHLIGHTS);
  const plot = mark?.closest('figure, .wf-stage, .pole-plane, .cv-plot') ?? mark;
  const box = plot?.getBoundingClientRect();
  if (!plot || !box || (box.top >= 0 && box.bottom <= window.innerHeight)) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  plot.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
}

/**
 * A tagged symbol (`[[id:text]]`). Inside a SymbolFocus it lights up matching plot
 * features on hover or focus, and a click or Enter pins the highlight.
 */
function Symbol({ tag, text }: { tag: string; text: string }) {
  const focus = useSymbolFocus();
  const content = parse(text);
  if (!focus) return <span className="math-sym">{content}</span>;
  const label = symbolLabels[tag] ?? tag;
  const pinned = focus.pinned === tag;
  const toggle = () => {
    focus.toggle(tag);
    if (!pinned) requestAnimationFrame(() => requestAnimationFrame(revealHighlight));
  };
  return (
    <span
      className={'math-sym is-live' + (focus.active === tag ? ' is-active' : '')}
      role="button"
      tabIndex={0}
      aria-pressed={pinned}
      aria-label={
        text + ': ' + label + (pinned ? '. Highlight pinned.' : '. Press to pin the highlight.')
      }
      title={label}
      data-symbol={tag}
      onPointerEnter={() => focus.hover(tag)}
      onPointerLeave={() => focus.hover(null)}
      onFocus={() => focus.hover(tag)}
      onBlur={() => focus.hover(null)}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        toggle();
      }}
    >
      {content}
    </span>
  );
}

function parse(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let buffer = '',
    i = 0,
    key = 0;
  const flush = () => {
    if (buffer) parts.push(buffer);
    buffer = '';
  };
  while (i < text.length) {
    const c = text[i];
    if ((c === '^' || c === '_') && i + 1 < text.length) {
      let j = i + 1,
        content: string | null = null;
      if (text[j] === '{') {
        let depth = 1;
        j++;
        const start = j;
        while (j < text.length && depth > 0) {
          if (text[j] === '{') depth++;
          else if (text[j] === '}') depth--;
          j++;
        }
        content = text.slice(start, j - 1);
      } else if (c === '_') {
        const run = /^[A-Za-z0-9]+/.exec(text.slice(j));
        if (run) {
          content = run[0];
          j += content.length;
        }
      } else if (text[j] !== ' ') {
        content = [...text.slice(j)][0];
        j += content.length;
      }
      if (content !== null) {
        flush();
        parts.push(c === '^' ? <sup key={key++}>{parse(content)}</sup> : <sub key={key++}>{parse(content)}</sub>);
        i = j;
        continue;
      }
    }
    buffer += c;
    i++;
  }
  flush();
  return parts;
}
