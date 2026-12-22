import { glossary } from './glossary.ts';
import { lessons } from './lessons.ts';
import { signalGuide } from './signal-guide.ts';
import { examples, type ExampleId } from './studio-examples.ts';
import { stripSymbols } from './symbols.ts';
import { theory } from './theory.ts';
import { generators } from '../signal-engine/generators.ts';
import type { Generator } from '../signal-engine/types.ts';
import { generatorNames } from '../workspace/model.ts';

/**
 * The knowledge index behind the Cmd/Ctrl + K palette: lessons, their theory concepts
 * and equations, the glossary, the signal library, the Studio examples and a few app
 * commands. Everything here is plain data, so the ranking is testable without a DOM.
 */
export type SearchKind = 'command' | 'lesson' | 'term' | 'concept' | 'equation' | 'signal' | 'example';
export const kindLabels: Record<SearchKind, string> = {
  command: 'Action',
  lesson: 'Lesson',
  term: 'Glossary',
  concept: 'Theory',
  equation: 'Equation',
  signal: 'Signal',
  example: 'Example',
};
export type LessonSection =
  'lesson-theory' | 'lesson-experiment' | 'lesson-practice' | 'lesson-check' | 'lesson-summary';
export type CommandId =
  | 'studio'
  | 'learning'
  | 'experiments'
  | 'examples'
  | 'share'
  | 'present'
  | 'glossary'
  | 'help'
  | 'tour';
export type SearchTarget =
  /** `concept` is a theory concept's title, for a jump straight to it. */
  | { kind: 'lesson'; lesson: string; section: LessonSection; concept?: string }
  | { kind: 'example'; example: ExampleId }
  | { kind: 'signal'; generator: Generator }
  | { kind: 'command'; command: CommandId };
export type SearchEntry = {
  id: string;
  kind: SearchKind;
  title: string;
  /** Where the entry lives, such as its lesson or library family. */
  context: string;
  /** The inline definition or explanation shown for the highlighted result. */
  detail: string;
  /** Extra words that should find this entry but are not shown. */
  keywords?: string;
  /** What choosing the entry does, phrased as a button label. */
  action: string;
  target: SearchTarget;
};

const commands: { id: CommandId; title: string; detail: string; keywords: string }[] = [
  {
    id: 'studio',
    title: 'Go to the Signal Studio',
    detail: 'Build, transform and inspect signals in the workspace.',
    keywords: 'home workspace rack',
  },
  {
    id: 'learning',
    title: 'Open the Learning lab',
    detail: 'Continue the guided course where you left off.',
    keywords: 'course lessons learn',
  },
  {
    id: 'examples',
    title: 'Browse example experiments',
    detail: 'Six concept investigations and five real-world signal models.',
    keywords: 'presets demos real world',
  },
  {
    id: 'experiments',
    title: 'Open saved experiments',
    detail: 'Experiments saved in this browser.',
    keywords: 'saved load files',
  },
  {
    id: 'share',
    title: 'Share this workspace',
    detail: 'Copy a link that holds the workspace, or make a challenge with hidden values.',
    keywords: 'link url instructor challenge student send',
  },
  {
    id: 'present',
    title: 'Start presentation mode',
    detail: 'Enlarged plots or lesson slides for a projector, stepped with the arrow keys.',
    keywords: 'lecture projector slides classroom fullscreen',
  },
  {
    id: 'glossary',
    title: 'Open the glossary',
    detail: 'Every course term with a short definition.',
    keywords: 'terms definitions dictionary',
  },
  {
    id: 'help',
    title: 'Studio help',
    detail: 'How the Studio works, with keyboard controls.',
    keywords: 'keyboard shortcuts guide',
  },
  {
    id: 'tour',
    title: 'Take the Studio tour',
    detail: 'A short walk through the Studio.',
    keywords: 'intro onboarding',
  },
];

const lessonTitle = new Map(lessons.map((l) => [l.id, l.title]));

export function buildSearchIndex(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const c of commands)
    out.push({
      id: 'command:' + c.id,
      kind: 'command',
      title: c.title,
      context: 'Phaseform',
      detail: c.detail,
      keywords: c.keywords,
      action: c.title,
      target: { kind: 'command', command: c.id },
    });
  lessons.forEach((l, i) => {
    const t = theory[l.id];
    out.push({
      id: 'lesson:' + l.id,
      kind: 'lesson',
      title: l.title,
      context: `${l.group} · lesson ${i + 1} of ${lessons.length}`,
      detail: l.objective + (t ? ' ' + stripSymbols(t.bigIdea) : ''),
      keywords: l.id,
      action: 'Open this lesson',
      target: { kind: 'lesson', lesson: l.id, section: 'lesson-theory' },
    });
    if (!t) return;
    t.concepts.forEach((c, k) =>
      out.push({
        id: `concept:${l.id}:${k}`,
        kind: 'concept',
        title: stripSymbols(c.title),
        context: l.title,
        detail: stripSymbols(c.body),
        action: 'Read it in the lesson',
        target: { kind: 'lesson', lesson: l.id, section: 'lesson-theory', concept: c.title },
      }),
    );
    t.equations.forEach((e, k) =>
      out.push({
        id: `equation:${l.id}:${k}`,
        kind: 'equation',
        title: stripSymbols(e.label),
        context: l.title,
        detail: stripSymbols(e.expr) + (e.note ? ' — ' + stripSymbols(e.note) : ''),
        action: 'See the equation in the lesson',
        target: { kind: 'lesson', lesson: l.id, section: 'lesson-theory' },
      }),
    );
  });
  for (const g of glossary)
    out.push({
      id: 'term:' + g.term,
      kind: 'term',
      title: g.term,
      context: lessonTitle.get(g.lesson) ?? '',
      detail: g.definition,
      action: 'Learn it in “' + (lessonTitle.get(g.lesson) ?? 'the course') + '”',
      target: { kind: 'lesson', lesson: g.lesson, section: 'lesson-theory' },
    });
  for (const g of generators) {
    const guide = signalGuide[g];
    out.push({
      id: 'signal:' + g,
      kind: 'signal',
      title: generatorNames[g],
      context: 'Signal library · ' + guide.family,
      detail: guide.description,
      keywords: guide.aliases + ' ' + g,
      action: 'Add it to the Studio',
      target: { kind: 'signal', generator: g },
    });
  }
  for (const e of examples)
    out.push({
      id: 'example:' + e.id,
      kind: 'example',
      title: e.title,
      context: e.category === 'real-world' ? 'Real-world signal model' : 'Concept investigation',
      detail: e.question + ' ' + (e.model ?? e.action),
      keywords: e.id,
      action: 'Open this example in the Studio',
      target: { kind: 'example', example: e.id },
    });
  return out;
}

/** Lower-case, strip accents and apostrophes, and split dashes into spaces. */
export function normalize(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
const words = (text: string) => (text ? text.split(' ') : []);

/** Levenshtein distance, giving up once it exceeds `limit`. */
export function editDistance(a: string, b: string, limit = 2) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

type Prepared = {
  entry: SearchEntry;
  title: string;
  compact: string;
  titleWords: string[];
  keywordWords: string[];
  contextWords: string[];
  detailWords: string[];
};
export type SearchIndex = Prepared[];
export const prepareIndex = (entries: SearchEntry[]): SearchIndex =>
  entries.map((entry) => {
    const title = normalize(entry.title);
    return {
      entry,
      title,
      compact: title.replace(/ /g, ''),
      titleWords: words(title),
      keywordWords: words(normalize(entry.keywords ?? '')),
      contextWords: words(normalize(entry.context)),
      detailWords: words(normalize(entry.detail)),
    };
  });

const kindBonus: Record<SearchKind, number> = {
  lesson: 6,
  term: 5,
  example: 4,
  command: 3,
  signal: 3,
  concept: 1,
  equation: 0,
};
const kindOrder: SearchKind[] = [
  'command',
  'lesson',
  'term',
  'example',
  'signal',
  'concept',
  'equation',
];

function tokenScore(p: Prepared, q: string) {
  let best = 0;
  const fuzzy = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  for (const w of p.titleWords) {
    if (w === q) return 30;
    if (w.startsWith(q)) best = Math.max(best, 20);
    else if (fuzzy && editDistance(q, w.slice(0, q.length + fuzzy), fuzzy) <= fuzzy)
      best = Math.max(best, 9);
  }
  if (q.length >= 3 && p.compact.includes(q)) best = Math.max(best, 12);
  for (const w of p.keywordWords) {
    if (w === q) best = Math.max(best, 14);
    else if (w.startsWith(q)) best = Math.max(best, 10);
    else if (fuzzy && editDistance(q, w, fuzzy) <= fuzzy) best = Math.max(best, 5);
  }
  if (best) return best;
  for (const w of p.contextWords) if (w.startsWith(q)) best = Math.max(best, 5);
  for (const w of p.detailWords)
    if (w === q) best = Math.max(best, 4);
    else if (q.length >= 3 && w.startsWith(q)) best = Math.max(best, 3);
  return best;
}

export type SearchResult = { entry: SearchEntry; score: number };

/**
 * Every word of the query must match the entry somewhere. Title matches outrank
 * keyword, context and detail matches; close misspellings of title words still count.
 * An empty query returns the commands and the real-world examples.
 */
export function search(index: SearchIndex, query: string, limit = 30): SearchResult[] {
  const q = normalize(query);
  if (!q)
    return index
      .filter(
        (p) =>
          p.entry.kind === 'command' || (p.entry.kind === 'example' && /^Real/.test(p.entry.context)),
      )
      .slice(0, limit)
      .map((p) => ({ entry: p.entry, score: 0 }));
  const tokens = words(q),
    compactQuery = q.replace(/ /g, '');
  const results: SearchResult[] = [];
  for (const p of index) {
    let score = 0;
    for (const t of tokens) {
      const s = tokenScore(p, t);
      if (!s) {
        score = 0;
        break;
      }
      score += s;
    }
    // A run-together query such as "ztransform" can still match the whole title.
    if (!score && compactQuery.length >= 4 && p.compact.includes(compactQuery)) score = 20;
    if (!score) continue;
    if (p.title === q || p.compact === compactQuery) score += 60;
    else if (p.title.startsWith(q)) score += 25;
    else if (p.title.includes(q)) score += 10;
    results.push({ entry: p.entry, score: score + kindBonus[p.entry.kind] });
  }
  return results
    .sort(
      (a, b) =>
        b.score - a.score ||
        kindOrder.indexOf(a.entry.kind) - kindOrder.indexOf(b.entry.kind) ||
        a.entry.title.length - b.entry.title.length,
    )
    .slice(0, limit);
}
