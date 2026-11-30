import { useState } from 'react';
import { BookOpen, GitBranch } from 'lucide-react';
import { lessons } from '../../lib/curriculum/lessons';
import { summarizeProgress, type CourseProgress } from '../../lib/curriculum/progress';
import { Modal } from '../studio/Modal';
export function ConceptMap({
  initial,
  progress,
  openLesson,
  close,
}: {
  initial: string;
  progress: CourseProgress;
  openLesson: (id: string) => void;
  close: () => void;
}) {
  const [id, set] = useState(initial);
  const summary = summarizeProgress(progress);
  const chosen = lessons.find((l) => l.id === id)!;
  const parents = lessons.filter((l) => chosen.prerequisites.includes(l.id)),
    children = lessons.filter((l) => l.prerequisites.includes(id));
  return (
    <Modal title="Prerequisite map" onClose={close} wide>
      <dl className="map-progress">
        <div>
          <dt>Experiments explored</dt>
          <dd>
            {summary.explored} / {lessons.length}
          </dd>
        </div>
        <div>
          <dt>Lesson checks passed</dt>
          <dd>
            {summary.passed} / {lessons.length}
          </dd>
        </div>
        <div>
          <dt>Answers submitted</dt>
          <dd>{summary.attempts}</dd>
        </div>
      </dl>
      {summary.next && (
        <p className="map-next">
          Suggested next lesson{' '}
          <button onClick={() => set(summary.next!.id)}>{summary.next.title}</button>
        </p>
      )}
      <label>
        Focus lesson
        <select value={id} onChange={(e) => set(e.target.value)}>
          {lessons.map((l) => (
            <option value={l.id} key={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      </label>
      <div className="map-branches">
        <div>
          <h3>Builds on</h3>
          {parents.length ? (
            parents.map((p) => (
              <button key={p.id} onClick={() => set(p.id)}>
                {p.title}
              </button>
            ))
          ) : (
            <small>Course starting point</small>
          )}
        </div>
        <div className="map-center">
          <GitBranch size={18} />
          <b>{chosen.title}</b>
        </div>
        <div>
          <h3>Used in</h3>
          {children.length ? (
            children.map((c) => (
              <button key={c.id} onClick={() => set(c.id)}>
                {c.title}
              </button>
            ))
          ) : (
            <small>Independent lab work</small>
          )}
        </div>
      </div>
      <p className="muted">{chosen.objective}</p>
      <div className="modal-actions">
        <button className="primary" onClick={() => openLesson(id)}>
          <BookOpen size={15} />
          Open lesson
        </button>
      </div>
    </Modal>
  );
}
