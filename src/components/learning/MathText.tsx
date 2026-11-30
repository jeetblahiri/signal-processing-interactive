import type { ReactNode } from 'react';

/**
 * Renders lightweight inline mathematics. `^{...}` and `_{...}` become superscripts and
 * subscripts, `^x` raises a single character, and `_abc` lowers a run of letters or digits.
 * Everything else is plain text, so Unicode symbols pass through unchanged.
 */
export function MathText({ text }: { text: string }) {
  return <>{parse(text)}</>;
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
