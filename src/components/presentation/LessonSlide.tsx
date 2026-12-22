'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Slide } from '../../lib/curriculum/presentation';
import { stripSymbols } from '../../lib/curriculum/symbols';
import { MathText } from '../learning/MathText';

/** One lesson slide. The experiment slide is the live lab, which Learning keeps mounted. */
export default function LessonSlide({ slide }: { slide: Exclude<Slide, { kind: 'experiment' }> }) {
  const [answer, setAnswer] = useState<number | null>(null);
  return (
    <section className={'lesson-slide slide-' + slide.kind} aria-label={slide.heading}>
      <h2>
        <MathText text={slide.heading} />
      </h2>
      {'text' in slide && (
        <p className="slide-text">
          <MathText text={slide.text} />
        </p>
      )}
      {slide.kind === 'equations' && (
        <div className="slide-equations">
          {slide.equations.map((e) => (
            <figure key={e.label}>
              <figcaption>{e.label}</figcaption>
              <div className="eq" role="math" aria-label={stripSymbols(e.expr)}>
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
      )}
      {slide.kind === 'takeaways' && (
        <ul className="slide-points">
          {slide.items.map((t) => (
            <li key={t}>
              <MathText text={t} />
            </li>
          ))}
        </ul>
      )}
      {slide.kind === 'question' && (
        <>
          <div className="slide-options">
            {slide.options.map((option, i) => {
              const state = answer !== i ? '' : i === slide.correct ? 'is-correct' : 'is-wrong';
              return (
                <button
                  type="button"
                  key={option}
                  className={state}
                  aria-pressed={answer === i}
                  onClick={() => setAnswer(i)}
                >
                  {state === 'is-correct' ? <Check /> : state === 'is-wrong' ? <X /> : null}
                  {option}
                </button>
              );
            })}
          </div>
          {answer !== null && (
            <p className="slide-feedback" role="status">
              {answer === slide.correct ? (
                <MathText text={slide.answer} />
              ) : (
                'Not quite. Choose another answer.'
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
