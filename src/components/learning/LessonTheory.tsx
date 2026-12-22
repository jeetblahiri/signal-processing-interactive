import { useState } from 'react';
import {
  Lightbulb,
  Sigma,
  ListChecks,
  TriangleAlert,
  Globe,
  Brain,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Circle,
  Sparkles,
} from 'lucide-react';
import type { DeeperQuestion, LessonTheory } from '../../lib/curriculum/theory';
import { stripSymbols, symbolTags } from '../../lib/curriculum/symbols';
import { conceptAnchor } from '../../lib/curriculum/theory-links';
import { MathText } from './MathText';
import './lesson-theory.css';

export function TheoryPrimer({
  theory,
  open,
  onToggle,
  highlight,
}: {
  theory: LessonTheory;
  /** Title of the concept a deep link asked for. */
  highlight?: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <section className="theory-primer" id="lesson-theory" aria-label="Concept primer">
      <div className="big-idea">
        <span className="big-idea-icon" aria-hidden="true">
          <Lightbulb size={19} />
        </span>
        <div>
          <div className="eyebrow">The big idea</div>
          <p>
            <MathText text={theory.bigIdea} />
          </p>
        </div>
      </div>
      <div className="panel theory-panel">
        <header>
          <Sigma size={17} />
          <h3>Theory and key equations</h3>
          <button
            className="text-btn theory-toggle"
            aria-expanded={open}
            onClick={onToggle}
            type="button"
          >
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            {open ? 'Hide theory' : 'Show theory'}
          </button>
        </header>
        {open && (
          <div className="theory-body">
            <div className="concepts">
              {theory.concepts.map((c, i) => (
                <div
                  className={'concept' + (c.title === highlight ? ' is-linked' : '')}
                  id={conceptAnchor(i)}
                  key={c.title}
                >
                  <h4>{c.title}</h4>
                  <p>
                    <MathText text={c.body} />
                  </p>
                </div>
              ))}
            </div>
            <div className="equations" aria-label="Key equations">
              {theory.equations.some((e) => symbolTags(e.expr + ' ' + (e.note ?? '')).length > 0) && (
                <p className="symbol-hint">
                  Highlighted symbols are linked to the experiment below. Point at one to light up what
                  it shows, or click or tap it to keep the highlight while you scroll.
                </p>
              )}
              {theory.equations.map((e) => (
                <figure className="equation-card" key={e.label}>
                  <figcaption>{e.label}</figcaption>
                  <div
                    className="eq"
                    role={symbolTags(e.expr).length ? 'group' : 'math'}
                    aria-label={stripSymbols(e.expr)}
                  >
                    <MathText text={e.expr} />
                  </div>
                  {e.note && (
                    <small>
                      <MathText text={e.note} />
                    </small>
                  )}
                </figure>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function GuidedSteps({
  steps,
  done,
  onToggle,
}: {
  steps: string[];
  done: number[];
  onToggle: (index: number) => void;
}) {
  const count = steps.filter((_, i) => done.includes(i)).length;
  return (
    <div className="guided-steps">
      <header>
        <span>
          <ListChecks size={16} />
          <strong>Try this</strong>
          <span className="muted">Predict first, then use the experiment to check.</span>
        </span>
        <span className={'step-count ' + (count === steps.length ? 'complete' : '')}>
          {count} / {steps.length}
        </span>
      </header>
      <ol>
        {steps.map((step, i) => (
          <li key={i} className={done.includes(i) ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={done.includes(i)} onChange={() => onToggle(i)} />
              <span className="step-index" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <MathText text={step} />
              </span>
            </label>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Insights({ theory }: { theory: LessonTheory }) {
  return (
    <div className="insight-grid">
      <section className="panel insight pitfalls">
        <div className="eyebrow">
          <TriangleAlert size={14} />
          Common pitfalls
        </div>
        <ul>
          {theory.pitfalls.map((p) => (
            <li key={p}>
              <MathText text={p} />
            </li>
          ))}
        </ul>
      </section>
      <section className="panel insight applications">
        <div className="eyebrow">
          <Globe size={14} />
          Where you will meet it
        </div>
        <ul>
          {theory.applications.map((p) => (
            <li key={p}>
              <MathText text={p} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Deeper({ q, n }: { q: DeeperQuestion; n: number }) {
  const [choice, setChoice] = useState<number | null>(null);
  const right = choice === q.correct;
  return (
    <div className="deeper-q">
      <p>
        <b>{n}.</b> <MathText text={q.prompt} />
      </p>
      <div className="quiz-options" role="group" aria-label={'Think deeper question ' + n}>
        {q.options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-pressed={choice === i}
            className={choice === i ? (right ? 'is-correct' : 'is-wrong') : undefined}
            onClick={() => setChoice(i)}
          >
            {choice === i ? <CheckCircle2 size={15} /> : <Circle size={13} />}
            <MathText text={option} />
          </button>
        ))}
      </div>
      {choice !== null && (
        <p className={'feedback ' + (right ? 'correct' : '')} role="status">
          <MathText text={(right ? '' : 'Not quite. ') + q.explain[choice]} />
        </p>
      )}
    </div>
  );
}

export function DeeperQuestions({ questions }: { questions: DeeperQuestion[] }) {
  if (!questions.length) return null;
  return (
    <div className="deeper">
      <div className="quiz-title">
        <Brain size={17} />
        <h3>Think deeper</h3>
        <span className="muted">Optional questions with an explanation for every answer.</span>
      </div>
      {questions.map((q, i) => (
        <Deeper q={q} n={i + 1} key={q.prompt} />
      ))}
    </div>
  );
}

export function Takeaways({ items }: { items: string[] }) {
  return (
    <div className="takeaways">
      <div className="eyebrow">
        <Sparkles size={14} />
        Key takeaways
      </div>
      <ul>
        {items.map((t) => (
          <li key={t}>
            <CheckCircle2 size={16} />
            <span>
              <MathText text={t} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
