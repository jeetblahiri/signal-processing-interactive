'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, GraduationCap, Play } from 'lucide-react';
import {
  CHALLENGE_TOLERANCES,
  challengeParams,
  challengeSources,
  createChallenge,
  MAX_PROMPT,
  openChallenge,
} from '../../lib/workspace/challenge';
import type { Shared } from '../../lib/workspace/share';
import type { Experiment } from '../../lib/signal-engine/types';
import { Modal } from '../studio/Modal';
import ShareLink from './ShareLink';
import './sharing.css';

const list = new Intl.ListFormat('en', { type: 'conjunction' });
const question = (labels: string[]) =>
  labels.length
    ? 'Measure the plots, then predict the ' + list.format(labels.map((l) => l.toLowerCase())) + '.'
    : '';

/** Share the workspace as a link, or turn it into a challenge with hidden values. */
export default function ShareDialog({
  exp,
  close,
  tryChallenge,
}: {
  exp: Experiment;
  close: () => void;
  tryChallenge: (challenge: Experiment) => void;
}) {
  const sources = useMemo(() => challengeSources(exp), [exp]);
  const [target, setTarget] = useState(
    () => (sources.find((n) => n.id === exp.selected) ?? sources[0])?.id ?? '',
  );
  const specs = challengeParams(sources.find((n) => n.id === target));
  const [hidden, setHidden] = useState<string[]>(() =>
    specs.some((s) => s.key === 'frequency') ? ['frequency'] : specs.slice(0, 1).map((s) => s.key),
  );
  const [written, setWritten] = useState<string | null>(null),
    [tolerance, setTolerance] = useState<number>(0.05),
    [challenge, setChallenge] = useState<Experiment | null>(null),
    [error, setError] = useState('');
  const chosen = specs.filter((s) => hidden.includes(s.key)),
    prompt = written ?? question(chosen.map((s) => s.label));
  const workspace = useMemo<Shared>(() => ({ kind: 'studio', experiment: exp }), [exp]),
    shared = useMemo<Shared | null>(
      () => challenge && { kind: 'studio', experiment: challenge },
      [challenge],
    );
  const open = openChallenge(exp);
  if (challenge && shared)
    return (
      <Modal title="Challenge link" onClose={close}>
        <p>
          Students see “{prompt}” The hidden values appear after they submit a prediction or ask for the
          answer.
        </p>
        <ShareLink shared={shared} label="Challenge link" />
        <p className="muted">
          The answer travels inside the link in encoded form, not encrypted. Use challenges for practice
          and class discussion rather than graded exams.
        </p>
        <div className="modal-actions">
          <button type="button" className="button" onClick={() => setChallenge(null)}>
            <ArrowLeft size={15} />
            Edit challenge
          </button>
          <button type="button" className="button" onClick={() => tryChallenge(challenge)}>
            <Play size={15} />
            Try it here
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title="Share this workspace" onClose={close}>
      <p>
        {open
          ? 'Anyone who opens this link gets the same challenge, with its values still hidden.'
          : 'Anyone who opens this link gets an editable copy of the signals, settings and view.'}
      </p>
      <ShareLink shared={workspace} label="Workspace link" />
      {!open && (
        <form
          className="challenge-form"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              setChallenge(createChallenge(exp, { target, hidden, prompt, tolerance }));
              setError('');
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <h3>
            <GraduationCap size={17} aria-hidden="true" />
            Instructor challenge
          </h3>
          {!sources.length ? (
            <p className="muted">
              Add a signal such as a sine, pulse or chirp to hide its values. Noise, sample sequences and
              the results of operations cannot be used.
            </p>
          ) : (
            <>
              <p className="muted">
                Hide some values of one signal and ask students to predict them from its plots.
              </p>
              <label>
                Mystery signal
                <select
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    const next = challengeParams(sources.find((n) => n.id === e.target.value));
                    setHidden((h) => {
                      const kept = h.filter((k) => next.some((s) => s.key === k));
                      return kept.length ? kept : next.slice(0, 1).map((s) => s.key);
                    });
                  }}
                >
                  {sources.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.symbol} · {n.name}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="challenge-params">
                <legend>Values to hide</legend>
                {specs.map((s) => (
                  <label key={s.key}>
                    <input
                      type="checkbox"
                      checked={hidden.includes(s.key)}
                      onChange={(e) =>
                        setHidden((h) =>
                          e.target.checked ? [...h, s.key] : h.filter((k) => k !== s.key),
                        )
                      }
                    />
                    {s.label}
                  </label>
                ))}
              </fieldset>
              <label>
                Question for the student
                <textarea
                  rows={2}
                  maxLength={MAX_PROMPT}
                  value={prompt}
                  onChange={(e) => setWritten(e.target.value)}
                />
              </label>
              <label>
                Accepted error
                <select value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))}>
                  {CHALLENGE_TOLERANCES.map((t) => (
                    <option key={t} value={t}>
                      ±{Math.round(t * 100)}%
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted">
                Students also see the experiment title and the names of the other signals, so check that
                those do not give the answer away.
              </p>
              {error && (
                <p className="share-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary" disabled={!chosen.length || !prompt.trim()}>
                Create challenge link
              </button>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
