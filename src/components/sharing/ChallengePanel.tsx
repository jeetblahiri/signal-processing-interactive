'use client';

import { useState, type FormEvent } from 'react';
import { Check, CircleHelp, Layers3, Target, X } from 'lucide-react';
import {
  challengeParams,
  challengeTarget,
  gradeChallenge,
  openChallenge,
  predictionError,
} from '../../lib/workspace/challenge';
import type { Experiment } from '../../lib/signal-engine/types';
import './sharing.css';

const show = (v: number) => String(Number(v.toPrecision(5))).replace('-', '−');

/** The question, prediction form and result of the workspace's challenge. */
export default function ChallengePanel({
  exp,
  submit,
  overlay,
  finish,
  select,
}: {
  exp: Experiment;
  /** An empty prediction shows the answer. */
  submit: (answers: Record<string, number>) => void;
  overlay: () => void;
  finish: () => void;
  select: (id: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({}),
    [asking, setAsking] = useState(false);
  const challenge = exp.instruments?.challenge,
    target = challengeTarget(exp);
  if (!challenge || !target) return null;
  if (openChallenge(exp)) {
    const specs = challengeParams(target).filter((s) => challenge.hidden.includes(s.key));
    const values = specs.map((s) => {
      const text = (drafts[s.key] ?? '').trim();
      return text ? Number(text.replace(',', '.').replace('−', '-')) : NaN;
    });
    const send = (e: FormEvent) => {
      e.preventDefault();
      submit(Object.fromEntries(specs.map((s, i) => [s.key, values[i]])));
    };
    return (
      <section className="panel challenge" aria-label="Challenge">
        <div className="eyebrow">
          <Target size={14} aria-hidden="true" />
          Challenge
        </div>
        <p className="challenge-prompt">{challenge.prompt}</p>
        <form onSubmit={send}>
          <div className="challenge-fields">
            {specs.map((s) => (
              <label key={s.key}>
                {s.label}
                {s.unit ? ' (' + s.unit + ')' : ''}
                <input
                  inputMode="text"
                  autoComplete="off"
                  aria-label={'Predicted ' + s.label.toLowerCase()}
                  value={drafts[s.key] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))}
                />
              </label>
            ))}
          </div>
          <div className="challenge-actions">
            <button className="primary" disabled={!values.every(Number.isFinite)}>
              <Check size={15} />
              Submit prediction
            </button>
            {exp.selected !== target.id && (
              <button type="button" className="button" onClick={() => select(target.id)}>
                Show the mystery signal
              </button>
            )}
            <button
              type="button"
              className="text-btn"
              onClick={() => (asking ? submit({}) : setAsking(true))}
            >
              <CircleHelp size={15} />
              {asking ? 'Yes, end the challenge and show it' : 'Show the answer'}
            </button>
          </div>
        </form>
        <p className="muted">
          Use Waveform, Frequency, Measure and Listen. You can also add a signal of your own and tune it
          until the two match. Views that would print the hidden values stay locked until you answer.
        </p>
      </section>
    );
  }
  const results = gradeChallenge(exp),
    skipped = !Object.keys(challenge.answers ?? {}).length,
    right = results.filter((r) => r.correct).length,
    error = predictionError(exp);
  return (
    <section className="panel challenge" aria-label="Challenge result">
      <div className="eyebrow">
        <Target size={14} aria-hidden="true" />
        Challenge result
      </div>
      <p className="challenge-prompt" role="status">
        {skipped
          ? 'Here are the hidden values.'
          : right === results.length
            ? 'Correct. Your prediction matches every hidden value.'
            : right
              ? `${right} of ${results.length} values are within the accepted error.`
              : 'Not within the accepted error yet. Compare the values below.'}
      </p>
      <table className="challenge-results">
        <thead>
          <tr>
            <th scope="col">Value</th>
            {!skipped && <th scope="col">Predicted</th>}
            <th scope="col">Actual</th>
            {!skipped && <th scope="col">Result</th>}
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {r.label}
                {r.unit ? ' (' + r.unit + ')' : ''}
              </th>
              {!skipped && <td>{show(r.predicted!)}</td>}
              <td>{show(r.actual)}</td>
              {!skipped && (
                <td className={r.correct ? 'is-right' : 'is-off'}>
                  {r.correct ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <X size={14} aria-hidden="true" />
                  )}
                  {r.correct ? 'Correct' : 'Off'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {error !== null && (
        <p className="muted">
          {error < 1e-9
            ? 'The predicted waveform is identical over this time window.'
            : 'Over this time window, the predicted waveform differs from the signal by ' +
              show(100 * error) +
              '% of its RMS amplitude.'}
        </p>
      )}
      <div className="challenge-actions">
        {!skipped && (
          <button type="button" className="button" onClick={overlay}>
            <Layers3 size={15} />
            Overlay my prediction
          </button>
        )}
        <button type="button" className="primary" onClick={finish}>
          Finish and keep the workspace
        </button>
      </div>
    </section>
  );
}
