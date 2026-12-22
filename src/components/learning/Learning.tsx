import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  FlaskConical,
  ListTree,
  PanelsTopLeft,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  LibraryBig,
  Clock,
  PartyPopper,
  Link2,
  Presentation as PresentationIcon,
} from 'lucide-react';
import { lessons } from '../../lib/curriculum/lessons';
import {
  readProgress,
  writeProgress,
  emptyRecord,
  type CourseProgress,
  type LessonProgress,
} from '../../lib/curriculum/progress';
import { lessonTheory } from '../../lib/curriculum/theory';
import type { Experiment } from '../../lib/signal-engine/types';
import FoundationsLab from './FoundationsLab';
import SystemsLab from './SystemsLab';
import SpectralLab from './SpectralLab';
import RationalLab from './RationalLab';
import { ConceptMap } from './ConceptMap';
import { Glossary } from './Glossary';
import { TheoryPrimer, GuidedSteps, Insights, DeeperQuestions, Takeaways } from './LessonTheory';
import { MathText } from './MathText';
import { SymbolFocus } from './SymbolFocus';
import { isPracticeLesson } from '../../lib/curriculum/fourier-practice';
import type { LabSettings } from '../../lib/curriculum/lab-settings';
import { conceptAnchor, findConcept } from '../../lib/curriculum/theory-links';
import { lessonSlides, stepSlide, type Step } from '../../lib/curriculum/presentation';
import { labShare, type Shared } from '../../lib/workspace/share';
import { PresentationBar, usePresentationKeys } from '../presentation/Presentation';
import LessonSlide from '../presentation/LessonSlide';
import ShareLink from '../sharing/ShareLink';
import { Modal } from '../studio/Modal';
import { LabScope } from './LabScope';
const groups = Array.from(new Set(lessons.map((l) => l.group)));
const representations = [
  [
    'series',
    'Fourier series',
    'A repeating waveform',
    'Lines at multiples of the fundamental frequency.',
  ],
  [
    'ctft',
    'CTFT',
    'An isolated continuous-time pulse',
    'A continuous spectrum describing amplitude and phase across frequency.',
  ],
  [
    'dtft',
    'DTFT',
    'A sequence of indexed samples',
    'A continuous frequency curve that repeats every 2π rad/sample.',
  ],
  [
    'dft',
    'DFT',
    'A finite record on a computer',
    'One coefficient per frequency bin. An FFT computes these same coefficients.',
  ],
] as const;
const sections = [
  ['lesson-theory', 'Theory'],
  ['lesson-experiment', 'Experiment'],
  ['lesson-practice', 'Practice'],
  ['lesson-check', 'Check'],
  ['lesson-summary', 'Summary'],
] as const;
const stepsKey = 'phaseform:course:steps:v1',
  theoryKey = 'phaseform:course:theory-open:v1';
function readSteps(): Record<string, number[]> {
  try {
    const data = JSON.parse(localStorage.getItem(stepsKey) ?? '{}');
    if (!data || typeof data !== 'object') return {};
    const out: Record<string, number[]> = {};
    for (const l of lessons)
      if (Array.isArray(data[l.id]))
        out[l.id] = data[l.id].filter((n: unknown) => Number.isInteger(n) && (n as number) >= 0);
    return out;
  } catch {
    return {};
  }
}
export default function Learning({
  close,
  load,
  current,
  initialActivity,
  initialLesson: requestedLesson,
  initialSection,
  initialConcept,
  initialSettings,
  openWorkspace,
  presenting = false,
  startPresenting,
  stopPresenting,
  requestKey = 0,
}: {
  close: () => void;
  load: (e: Experiment) => void;
  current: Experiment;
  initialActivity?: 'dft-practice' | 'sampling';
  initialLesson?: string;
  /** Section to scroll to once the requested lesson is showing. */
  initialSection?: (typeof sections)[number][0];
  /** A theory concept of the requested lesson to scroll to and highlight. */
  initialConcept?: string;
  /** Lab controls from a shared link, for the requested lesson only. */
  initialSettings?: LabSettings;
  /** Opens the Studio workspace prepared for a lesson. */
  openWorkspace: (lesson: string) => void;
  presenting?: boolean;
  startPresenting: () => void;
  stopPresenting: () => void;
  /** Changes with every navigation request, so asking for the open lesson again still scrolls. */
  requestKey?: number;
}) {
  const initialLesson =
    initialActivity === 'dft-practice'
      ? 'dft'
      : (initialActivity ??
        (requestedLesson && lessons.some((l) => l.id === requestedLesson) ? requestedLesson : undefined));
  const [practiceEntry, setPracticeEntry] = useState(initialActivity === 'dft-practice');
  const [progress, setProgress] = useState<CourseProgress>({
      active: initialLesson ?? lessons[0].id,
      records: {},
    }),
    [ready, setReady] = useState(false),
    [storageIssue, setStorageIssue] = useState(false);
  const [map, setMap] = useState(false),
    [glossary, setGlossary] = useState(false),
    [answer, setAnswer] = useState<number | null>(null),
    [steps, setSteps] = useState<Record<string, number[]>>({}),
    [theoryOpen, setTheoryOpen] = useState(true),
    [section, setSection] = useState<string>(sections[0][0]),
    [pending, setPending] = useState<string | null>(null),
    [slideIndex, setSlideIndex] = useState(0),
    [sharing, setSharing] = useState<Shared | null>(null),
    /** The request whose link settings and highlight the reader has moved on from. */
    [spent, setSpent] = useState<number | null>(null);
  const labSettings = useRef<LabSettings>({});
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      const saved = readProgress(localStorage);
      setProgress(initialLesson ? { ...saved, active: initialLesson } : saved);
      setSteps(readSteps());
      setTheoryOpen(localStorage.getItem(theoryKey) !== 'false');
    } catch {
      setStorageIssue(true);
    }
    setReady(true);
    setPending(initialSection ?? null);
  }, [initialLesson, initialSection, requestKey]);
  useEffect(() => {
    if (ready)
      try {
        writeProgress(progress, localStorage);
      } catch {
        setStorageIssue(true);
      }
  }, [ready, progress]);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(stepsKey, JSON.stringify(steps));
      localStorage.setItem(theoryKey, String(theoryOpen));
    } catch {
      setStorageIssue(true);
    }
  }, [ready, steps, theoryOpen]);
  const lesson = lessons.find((l) => l.id === progress.active) ?? lessons[0],
    i = lessons.indexOf(lesson),
    r = progress.records[lesson.id] ?? emptyRecord,
    theory = lessonTheory(lesson.id),
    previous = lessons[i - 1],
    next = lessons[i + 1];
  const requested = spent !== requestKey && lesson.id === initialLesson;
  const slides = lessonSlides(lesson.id),
    slide = slides[Math.min(slideIndex, slides.length - 1)],
    onSlide = presenting && slide.kind !== 'experiment';
  const completed = Object.values(progress.records).filter((x) => x.completed).length;
  // Scroll to a requested section once the requested lesson has rendered.
  useEffect(() => {
    if (!ready || !pending || (initialLesson && lesson.id !== initialLesson)) return;
    if (pending === 'lesson-theory') setTheoryOpen(true);
    const k =
      initialConcept && pending === 'lesson-theory'
        ? findConcept({ lesson: lesson.id, concept: initialConcept })
        : -1;
    const target = k < 0 ? pending : conceptAnchor(k);
    setPending(null);
    setSection(pending);
    // Clearing `pending` re-runs this effect, so the scroll is not cancelled on cleanup.
    requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }));
  }, [ready, pending, lesson.id, initialLesson, initialConcept]);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const targets = sections
      .map(([id]) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setSection(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -65% 0px' },
    );
    targets.forEach((t) => observer.observe(t));
    // The last section may never reach the observation band, so mark it at the end of the page.
    const atEnd = () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4)
        setSection(sections[sections.length - 1][0]);
    };
    window.addEventListener('scroll', atEnd, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', atEnd);
    };
  }, [lesson.id, theoryOpen, presenting]);
  function select(id: string) {
    setSpent(requestKey);
    setSlideIndex(0);
    setPracticeEntry(false);
    setAnswer(null);
    setMap(false);
    setGlossary(false);
    setSection(sections[0][0]);
    setProgress((p) => ({ ...p, active: id }));
    if (anchor.current && anchor.current.getBoundingClientRect().top < 0)
      anchor.current.scrollIntoView({ block: 'start' });
  }
  // A presentation starts at the section the reader was in.
  useEffect(() => {
    if (!presenting) return;
    const kind = (
      {
        'lesson-experiment': 'experiment',
        'lesson-practice': 'example',
        'lesson-check': 'question',
        'lesson-summary': 'takeaways',
      } as Record<string, string>
    )[section];
    setSlideIndex(Math.max(0, lessonSlides(lesson.id).findIndex((s) => s.kind === kind)));
    // Only entering presentation mode moves the slide, not later lesson changes.
  }, [presenting]);
  const step = (s: Step) => {
    const at = stepSlide({ lesson: lesson.id, slide: slideIndex }, s);
    if (at.lesson !== lesson.id) select(at.lesson);
    setSlideIndex(at.slide);
    window.scrollTo?.({ top: 0 });
  };
  usePresentationKeys(presenting, step, stopPresenting);
  const jump = (id: string) => {
    setSection(id);
    document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const record = (f: (prev: LessonProgress) => LessonProgress) =>
    setProgress((p) => ({
      ...p,
      records: { ...p.records, [lesson.id]: f(p.records[lesson.id] ?? emptyRecord) },
    }));
  const explore = () => {
    if (!r.explored) record((prev) => ({ ...prev, explored: true }));
  };
  const respond = (n: number) => {
    setAnswer(n);
    record((prev) => ({
      ...prev,
      attempts: prev.attempts + 1,
      correct: prev.correct || n === lesson.correct,
    }));
  };
  const toggleStep = (n: number) =>
    setSteps((s) => {
      const list = s[lesson.id] ?? [];
      return {
        ...s,
        [lesson.id]: list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort(),
      };
    });
  const title = (id: string) => lessons.find((l) => l.id === id)?.title ?? id;
  const hint = answer !== null && answer !== lesson.correct ? theory?.checkHints[answer] : undefined;
  return (
    <main className="shell course-shell">
      {presenting && (
        <PresentationBar
          title={lesson.title}
          position={`Lesson ${i + 1} of ${lessons.length} · slide ${slideIndex + 1} of ${slides.length}`}
          vertical="lesson"
          step={step}
          exit={stopPresenting}
        />
      )}
      <div className="course-header">
        <div>
          <div className="context-line">
            <span className="small-rule" />
            Signals &amp; systems laboratory
          </div>
          <h1>Learning lab</h1>
          <p>Build the intuition, see the mathematics, test a prediction, then check your reasoning.</p>
        </div>
        <div className="course-header-actions">
          <button className="button" onClick={startPresenting}>
            <PresentationIcon size={16} />
            Present
          </button>
          <button className="button" onClick={() => setGlossary(true)}>
            <LibraryBig size={16} />
            Glossary
          </button>
          <button className="button" onClick={close}>
            <PanelsTopLeft size={16} />
            Return to Studio
          </button>
        </div>
      </div>
      <div className="course-layout">
        <aside className="course-nav panel">
          <div className="course-nav-head">
            <GraduationCap size={18} />
            <strong>Course navigator</strong>
          </div>
          <div className="course-progress">
            <div>
              <span>Lesson progress</span>
              <b>
                {completed} / {lessons.length}
              </b>
            </div>
            <progress max={lessons.length} value={completed} />
            <button className="text-btn" onClick={() => setMap(true)}>
              <ListTree size={14} />
              Prerequisite map
            </button>
          </div>
          <select
            className="mobile-course-select"
            aria-label="Choose a lesson"
            value={lesson.id}
            onChange={(e) => select(e.target.value)}
          >
            {groups.map((g) => (
              <optgroup label={g} key={g}>
                {lessons
                  .filter((l) => l.group === g)
                  .map((l) => (
                    <option value={l.id} key={l.id}>
                      {l.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <div className="module-list">
            {groups.map((group) => {
              const items = lessons.filter((l) => l.group === group),
                done = items.filter((l) => progress.records[l.id]?.completed).length;
              return (
                <details key={group} open={group === lesson.group || undefined}>
                  <summary>
                    <span>{group}</span>
                    <small className={done === items.length ? 'module-done' : ''}>
                      {done}/{items.length}
                    </small>
                  </summary>
                  {items.map((l) => (
                    <button
                      aria-current={l.id === lesson.id ? 'page' : undefined}
                      key={l.id}
                      onClick={() => select(l.id)}
                    >
                      {progress.records[l.id]?.completed ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <Circle size={11} />
                      )}
                      <span>{l.title}</span>
                    </button>
                  ))}
                </details>
              );
            })}
          </div>
        </aside>
        <article className="course-article" ref={anchor}>
          {onSlide && <LessonSlide key={lesson.id + slideIndex} slide={slide} />}
          <div className="lesson-heading">
            <div className="lesson-meta">
              <div className="eyebrow">{lesson.group}</div>
              <span className="lesson-count">
                Lesson {i + 1} of {lessons.length}
                {theory && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <Clock size={12} aria-hidden="true" /> about {theory.minutes} min
                  </>
                )}
                {r.completed && (
                  <span className="lesson-done-badge">
                    <CheckCircle2 size={12} /> Completed
                  </span>
                )}
              </span>
              <span className="lesson-pager">
                <button
                  className="icon-btn"
                  aria-label="Previous lesson"
                  title={previous ? 'Previous: ' + previous.title : undefined}
                  disabled={!previous}
                  onClick={() => previous && select(previous.id)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  className="icon-btn"
                  aria-label="Next lesson"
                  title={next ? 'Next: ' + next.title : undefined}
                  disabled={!next}
                  onClick={() => next && select(next.id)}
                >
                  <ChevronRight size={17} />
                </button>
              </span>
            </div>
            <h2>{lesson.title}</h2>
            <p>{lesson.objective}</p>
            {lesson.prerequisites.length > 0 && (
              <div className="prereq">
                <span>Builds on</span>
                {lesson.prerequisites.map((pre) => (
                  <button onClick={() => select(pre)} key={pre}>
                    {title(pre)}
                  </button>
                ))}
              </div>
            )}
            <button className="button lesson-to-studio" onClick={() => openWorkspace(lesson.id)}>
              <PanelsTopLeft size={15} />
              Experiment in Studio
            </button>
          </div>
          <nav className="lesson-sections" aria-label="Lesson sections">
            {sections.map(([id, label], n) => (
              <button
                key={id}
                type="button"
                aria-current={section === id ? 'true' : undefined}
                onClick={() => jump(id)}
              >
                <span aria-hidden="true">{n + 1}</span>
                {label}
              </button>
            ))}
          </nav>
          <SymbolFocus key={lesson.id}>
            {theory && !presenting && (
              <TheoryPrimer
                theory={theory}
                highlight={requested ? initialConcept : undefined}
                open={theoryOpen}
                onToggle={() => setTheoryOpen((o) => !o)}
              />
            )}
            {isPracticeLesson(lesson.id) && !presenting && (
              <details className="fourier-guide">
                <summary>Which Fourier representation fits my signal?</summary>
                <ul>
                  {representations.map(([id, name, input, result]) => (
                    <li key={id}>
                      <button
                        className="text-btn"
                        aria-current={lesson.id === id ? 'page' : undefined}
                        onClick={() => select(id)}
                      >
                        {name}
                      </button>
                      <span>
                        <b>{input}.</b> {result}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <section
              // A link that arrives while its lesson is open starts the lab afresh.
              key={lesson.id + ':' + (requested && initialSettings ? requestKey : '')}
              className="panel learning-experiment"
              id="lesson-experiment"
              hidden={onSlide}
            >
              <header>
                <FlaskConical size={17} />
                <h3>Interactive experiment</h3>
                {r.explored && (
                  <span className="explored-badge">
                    <Check size={13} /> Explored
                  </span>
                )}
                <button
                  type="button"
                  className="text-btn share-lab"
                  onClick={() =>
                    setSharing(labShare(lesson.id, structuredClone(labSettings.current), current))
                  }
                >
                  <Link2 size={15} />
                  Share this lab
                </button>
              </header>
              {theory && (
                <GuidedSteps
                  steps={theory.steps}
                  done={steps[lesson.id] ?? []}
                  onToggle={toggleStep}
                />
              )}
              <div
                className="lesson-stage"
                onChangeCapture={explore}
                onPointerUpCapture={explore}
                onKeyUpCapture={explore}
              >
                <LabScope
                  initial={requested ? initialSettings : undefined}
                  current={labSettings}
                >
                  {lesson.group === 'Signal foundations' ? (
                    <FoundationsLab lesson={lesson.id} load={load} current={current} />
                  ) : lesson.group === 'Systems and convolution' ? (
                    <SystemsLab lesson={lesson.id} experiment={current} load={load} />
                  ) : lesson.group === 'Complex transforms' ? (
                    <RationalLab lesson={lesson.id} experiment={current} />
                  ) : (
                    <SpectralLab
                      lesson={lesson.id}
                      experiment={current}
                      load={load}
                      startInPractice={practiceEntry}
                      onPracticeAttempt={(independentCorrect) =>
                        record((prev) => ({
                          ...prev,
                          explored: true,
                          attempts: prev.attempts + 1,
                          correct: prev.correct || independentCorrect,
                        }))
                      }
                    />
                  )}
                </LabScope>
              </div>
            </section>
          </SymbolFocus>
          {!presenting && (
            <>
              <div className="practice-grid" id="lesson-practice">
                <section className="panel practice">
                  <div className="eyebrow">Worked example</div>
                  <p>
                    <MathText text={lesson.example} />
                  </p>
                </section>
                <section className="panel practice">
                  <div className="eyebrow">Lab challenge</div>
                  <p>
                    <MathText text={lesson.challenge} />
                  </p>
                </section>
              </div>
              {theory && <Insights theory={theory} />}
              <section className="panel quiz" id="lesson-check">
                <div className="quiz-title">
                  <BookOpen size={17} />
                  <h3>Knowledge check</h3>
                </div>
                <p>
                  <MathText text={lesson.question} />
                </p>
                <div className="quiz-options">
                  {lesson.options.map((option, n) => (
                    <button
                      aria-pressed={answer === n}
                      className={
                        answer === n ? (n === lesson.correct ? 'is-correct' : 'is-wrong') : undefined
                      }
                      key={option}
                      onClick={() => respond(n)}
                    >
                      {answer === n ? <CheckCircle2 size={15} /> : <Circle size={13} />} {option}
                    </button>
                  ))}
                </div>
                {answer !== null && (
                  <p className={'feedback ' + (answer === lesson.correct ? 'correct' : '')} role="status">
                    <MathText
                      text={
                        answer === lesson.correct
                          ? 'Correct. ' + lesson.rationale
                          : 'Not quite. ' + (hint || 'Revisit the theory above and try another answer.')
                      }
                    />
                  </p>
                )}
                {theory && <DeeperQuestions key={lesson.id} questions={theory.deeper} />}
              </section>
              <section
                className={'panel lesson-summary ' + (r.completed ? 'is-complete' : '')}
                id="lesson-summary"
              >
                {theory && <Takeaways items={theory.takeaways} />}
                <div className="completion">
                  <span>
                    {r.completed ? (
                      <>
                        <PartyPopper size={15} /> Lesson completed
                      </>
                    ) : !r.explored ? (
                      'Explore the lab before marking it complete.'
                    ) : !r.correct ? (
                      lesson.id === 'sampling' ? (
                        'Pass the knowledge check or predict an apparent frequency on your first try without a hint.'
                      ) : isPracticeLesson(lesson.id) ? (
                        'Pass the knowledge check or solve a Practice problem on your first try without a hint.'
                      ) : (
                        'Answer the knowledge check to complete this lesson.'
                      )
                    ) : lesson.id === 'sampling' ? (
                      'Sampling lesson check passed.'
                    ) : isPracticeLesson(lesson.id) ? (
                      'Fourier lesson check passed.'
                    ) : (
                      'Experiment explored and knowledge check passed.'
                    )}
                  </span>
                  {r.completed ? (
                    next ? (
                      <button className="primary" onClick={() => select(next.id)}>
                        Next: {next.title}
                        <ChevronRight size={15} />
                      </button>
                    ) : (
                      <button className="button" onClick={close}>
                        <PanelsTopLeft size={15} />
                        Back to the Studio
                      </button>
                    )
                  ) : (
                    <button
                      className="primary"
                      disabled={!r.explored || !r.correct}
                      onClick={() => record((prev) => ({ ...prev, completed: true }))}
                    >
                      <Check size={15} />
                      Mark complete
                    </button>
                  )}
                </div>
              </section>
            </>
          )}
          {storageIssue && (
            <p className="lesson-note" role="status">
              Browser storage is unavailable. Progress is available during this visit.
            </p>
          )}
        </article>
      </div>
      {map && (
        <ConceptMap
          progress={progress}
          initial={lesson.id}
          openLesson={select}
          close={() => setMap(false)}
        />
      )}
      {glossary && <Glossary close={() => setGlossary(false)} openLesson={select} />}
      {sharing && (
        <Modal title="Share this lab" onClose={() => setSharing(null)}>
          <p>The link opens this lesson at its experiment, with the controls set as they are now.</p>
          <ShareLink shared={sharing} label="Lab link" />
        </Modal>
      )}
    </main>
  );
}
