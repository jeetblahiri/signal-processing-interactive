'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LessonChart } from './LessonChart';
import {
  fourierProblem,
  gradeFourier,
  isPracticeLesson,
  newPracticeRun,
  nextFourier,
  readPracticeRun,
  submitFourier,
  type Grading,
  type PracticeLesson,
  type PracticeRun,
} from '../../lib/curriculum/fourier-practice.ts';
import './fourier-practice.css';

type Props = { lesson: string; onAttempt?: (independentCorrect: boolean) => void };

function PracticeSession({ lesson, onAttempt }: Props & { lesson: PracticeLesson }) {
  const key = 'phaseform:fourier-practice:v1:' + lesson;
  const [run, setRun] = useState<PracticeRun>(newPracticeRun);
  const [ready, setReady] = useState(false);
  const [feedback, setFeedback] = useState<Grading | null>(null);
  useEffect(() => {
    try {
      setRun(readPracticeRun(sessionStorage.getItem(key)));
    } catch {
      /* Work offline without storage. */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (ready)
      try {
        sessionStorage.setItem(key, JSON.stringify(run));
      } catch {
        /* In-memory practice stays available. */
      }
  }, [key, ready, run]);
  const problem = useMemo(() => fourierProblem(lesson, run.index), [lesson, run.index]);
  const done = run.status !== 'open';
  const completed = run.index + Number(done);
  function check(event: FormEvent) {
    event.preventDefault();
    if (done) return;
    const grade = gradeFourier(problem, run.guess);
    setFeedback(grade);
    const next = submitFourier(run, grade);
    if (next !== run) {
      setRun(next);
      onAttempt?.(next.independent > run.independent);
    }
  }
  function answer(guess: string) {
    setFeedback(null);
    setRun((current) => ({ ...current, guess }));
  }
  function next() {
    setFeedback(null);
    setRun(nextFourier);
  }

  return (
    <section className="fourier-practice" aria-label="Fourier practice">
      <div className="fp-progress">
        <span>Problem {run.index + 1}</span>
        <span aria-label="Practice progress">
          {run.independent} solved unaided · {completed} completed
        </span>
      </div>
      <div className="fp-prompt">
        <h3>{problem.topic}</h3>
        <p>{problem.given}</p>
      </div>
      <LessonChart key={run.index} {...problem.input} />
      <form className="fp-form" onSubmit={check}>
        <h4>{problem.question}</h4>
        {problem.choices ? (
          <fieldset className="fp-choices" disabled={done}>
            <legend>Your prediction</legend>
            {problem.choices.map((choice, i) => (
              <label key={choice}>
                <input
                  type="radio"
                  name={'fourier-answer-' + lesson}
                  value={i}
                  checked={run.guess === String(i)}
                  onChange={() => answer(String(i))}
                />
                {choice}
              </label>
            ))}
          </fieldset>
        ) : (
          <label className="fp-answer">
            <span>Your prediction</span>
            <input
              type="text"
              inputMode="text"
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              aria-label="Your prediction"
              aria-invalid={feedback?.kind === 'invalid'}
              value={run.guess}
              disabled={done}
              onChange={(event) => answer(event.target.value)}
            />
            <span className="fp-unit">{problem.unit}</span>
          </label>
        )}
        {!done ? (
          <div className="fp-actions">
            <button type="submit" className="button primary">
              Check answer
            </button>
            <button
              type="button"
              className="button mini"
              aria-expanded={run.hint}
              disabled={run.hint}
              onClick={() => setRun((current) => ({ ...current, hint: true }))}
            >
              Show hint
            </button>
            <button
              type="button"
              className="button mini"
              onClick={() => {
                setRun((current) =>
                  current.status === 'open' ? { ...current, status: 'revealed' } : current,
                );
                setFeedback(null);
              }}
            >
              Reveal solution
            </button>
          </div>
        ) : (
          <p className="fp-verdict" role="status">
            {run.status === 'revealed'
              ? 'Solution revealed.'
              : run.hint || run.attempts > 1
                ? 'Correct after practice.'
                : 'Correct on your first try.'}
          </p>
        )}
        {!done && feedback && (
          <p className="fp-feedback" role="status">
            {feedback.kind === 'wrong' ? 'Try again. ' : ''}
            {feedback.message}
          </p>
        )}
        {run.hint && !done && feedback?.message !== problem.hint && (
          <p className="fp-hint">{problem.hint}</p>
        )}
        {!done && !problem.choices && !problem.integer && (
          <small>Fractions and decimals are accepted. Use 0.5% tolerance, or 10⁻⁷ at zero.</small>
        )}
      </form>
      {done && (
        <section className="fp-worked" aria-label="Worked solution">
          <h4>Worked solution</h4>
          <p className="fp-equation">{problem.working}</p>
          <p>{problem.explanation}</p>
          <LessonChart {...problem.result} />
          <button type="button" className="button primary" onClick={next}>
            Next problem
          </button>
        </section>
      )}
    </section>
  );
}
export default function FourierPractice({ lesson, onAttempt }: Props) {
  return isPracticeLesson(lesson) ? (
    <PracticeSession key={lesson} lesson={lesson} onAttempt={onAttempt} />
  ) : null;
}
