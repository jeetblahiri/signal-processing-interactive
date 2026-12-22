'use client';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  AudioLines,
  PanelsTopLeft,
  FolderOpen,
  BookOpen,
  CircleHelp,
  Monitor,
  Undo2,
  Redo2,
  Download,
  Save,
  ChevronDown,
  Pencil,
  FileCode2,
  FileSpreadsheet,
  Upload,
  Radio,
  Waves,
  ChartNoAxesColumn,
  Check,
  FilePlus2,
  X,
  Trash2,
  CircleAlert,
  HardDrive,
  Keyboard,
  FileText,
  GraduationCap,
  ChevronRight,
  Compass,
  LibraryBig,
  Search,
  Link2,
  Presentation as PresentationIcon,
} from 'lucide-react';
import type { Experiment, Generator, Params } from '../../lib/signal-engine/types';
import { equation, validateGraph } from '../../lib/signal-engine/index';
import {
  initialExperiment,
  createHistory,
  historyReducer,
  createSource,
  createComplexPair,
  applyUnary,
  applyBinary,
  updateParams,
  selectSignal,
  toggleVisible,
  setDomain,
  removeSignal,
  exportJSON,
  exportCSV,
  parseExperiment,
  saveExperiment,
  listExperiments,
  loadExperiment,
  deleteExperiment,
  autosave,
  restoreAutosave,
  MAX_EXPERIMENT_BYTES,
  decodeShare,
  isShareHash,
} from '../../lib/workspace/index';
import {
  challengeTarget,
  closeChallenge,
  concealChallenge,
  openChallenge,
  overlayPrediction,
  submitChallenge,
} from '../../lib/workspace/challenge';
import { lessonWorkspace } from '../../lib/workspace/lesson-workspaces';
import type { LabSettings } from '../../lib/curriculum/lab-settings';
import {
  presentationViews,
  stepStudio,
  studioPosition,
  viewNames,
  type Step,
} from '../../lib/curriculum/presentation';
import { studioPrograms } from '../../lib/export/index';
import {
  PlotScale,
  PRESENTING_SCALE,
  PresentationBar,
  usePresentationKeys,
} from '../presentation/Presentation';
import ShareDialog from '../sharing/ShareDialog';
import ChallengePanel from '../sharing/ChallengePanel';
import { download } from '../files';
import Instruments from './Instruments';
import Examples, { ExamplesButton } from './Examples';
import CommandPalette from './CommandPalette';
import type { ExampleId } from '../../lib/workspace/examples';
import type { LessonSection, SearchTarget } from '../../lib/curriculum/search';
import { generatorNames } from '../../lib/workspace/model';
import { buildExample } from '../../lib/workspace/examples';
import type { StudioInstruments } from '../../lib/workspace/instruments';
import Library from './Library';
import { chainStages } from '../../lib/signal-engine/chain';
import { foundationDefaults, foundationExperiment } from '../../lib/curriculum/foundations';
import ImportSamples from './ImportSamples';
import { validCoordinate } from '../../lib/workspace/instruments';
import { currentConvolution, isConvolutionNode, showConvolution } from '../../lib/workspace/convolution';
import Inspector from './Inspector';
import { Rack, Notebook } from './Panels';
import { Modal } from './Modal';
import Learning from '../learning/Learning';
import { Glossary } from '../learning/Glossary';
import { Welcome, welcomeKey } from './Welcome';
import { Tour } from './Tour';
import { lessons } from '../../lib/curriculum/lessons';
import { readProgress, summarizeProgress } from '../../lib/curriculum/progress';
type Panel =
  | 'fourier-practice'
  | 'sampling-lesson'
  | 'help'
  | 'experiments'
  | 'save'
  | 'rename'
  | 'new'
  | 'learning'
  | 'examples'
  | 'samples-import'
  | 'glossary'
  | 'share'
  | null;
type Saved = ReturnType<typeof listExperiments>;
function Logomark() {
  return (
    <span className="brand-icon">
      <svg viewBox="0 0 36 36" aria-hidden="true" fill="none">
        <path
          d="M5 19h5l3-11 6 22 4-22 3 11h5"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
export default function Studio() {
  const [history, setHistory] = useState(() => createHistory(initialExperiment())),
    exp = history.present;
  const [mobileView, setMobileView] = useState<'rack' | 'library' | 'inspector'>('rack');
  const [panel, setPanel] = useState<Panel>(null),
    [exporting, setExporting] = useState(false),
    [saved, setSaved] = useState<Saved>([]),
    [draft, setDraft] = useState(''),
    [deleteId, setDeleteId] = useState<string | null>(null),
    [ready, setReady] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null),
    [autosaveOK, setAutosaveOK] = useState(false);
  const [lessonTarget, setLessonTarget] = useState<{
      id?: string;
      section?: LessonSection;
      concept?: string;
      /** Lab controls from a shared link. */
      settings?: LabSettings;
      key: number;
    }>({ key: 0 }),
    [searching, setSearching] = useState(false),
    [shortcut, setShortcut] = useState('Ctrl K'),
    [touring, setTouring] = useState(false),
    [welcome, setWelcome] = useState(false),
    [viaLink, setViaLink] = useState(false),
    [presenting, setPresenting] = useState(false),
    [presentingControls, setPresentingControls] = useState(false),
    [showCode, setShowCode] = useState(false),
    [course, setCourse] = useState<{ completed: number; next?: string } | null>(null);
  const upload = useRef<HTMLInputElement>(null),
    toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    restoreFailed = useRef(false);
  const tell = useCallback((message: string, error = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text: message, error });
    toastTimer.current = setTimeout(() => setToast(null), error ? 8500 : 3000);
  }, []);
  const attempt = (f: () => void) => {
    try {
      f();
    } catch (e) {
      tell((e as Error).message, true);
    }
  };
  const commit = (next: Experiment, group?: string) =>
    setHistory((h) => historyReducer(h, { type: 'commit', next, group }));
  const display = (instruments: StudioInstruments) =>
    setHistory((h) => ({ ...h, group: undefined, present: { ...h.present, instruments } }));
  const perform = (fn: () => Experiment, group?: string) => attempt(() => commit(fn(), group));
  const finish = () => setHistory((h) => historyReducer(h, { type: 'finish' }));
  const openSaved = () => {
    attempt(() => setSaved(listExperiments()));
    setPanel('experiments');
    setDeleteId(null);
  };
  const showSave = () => {
    setDraft(exp.title);
    setPanel('save');
  };
  const undo = useCallback(() => setHistory((h) => historyReducer(h, { type: 'undo' })), []),
    redo = useCallback(() => setHistory((h) => historyReducer(h, { type: 'redo' })), []);
  useEffect(() => {
    try {
      const last = restoreAutosave();
      if (last) setHistory(createHistory(last));
    } catch (e) {
      restoreFailed.current = true;
      tell((e as Error).message, true);
    }
    setReady(true);
  }, [tell]);
  // Open a shared link now, and again if one is pasted into the address bar later.
  useEffect(() => {
    const open = async () => {
      const { hash, pathname, search } = window.location;
      if (!isShareHash(hash)) return;
      // Take the link out of the address first, so a reload keeps the student's own work.
      window.history.replaceState(window.history.state, '', pathname + search);
      setViaLink(true);
      try {
        const shared = await decodeShare(hash);
        const next = shared.experiment;
        if (next) setHistory((h) => historyReducer(h, { type: 'commit', next }));
        setSearching(false);
        setTouring(false);
        if (shared.kind === 'studio') {
          setPanel(null);
          setMobileView('rack');
        } else {
          setLessonTarget((t) => ({
            id: shared.lesson,
            section: 'lesson-experiment',
            settings: shared.settings,
            key: t.key + 1,
          }));
          setPanel('learning');
        }
        tell(
          next
            ? 'Shared ' +
                (openChallenge(next) ? 'challenge' : shared.kind === 'lab' ? 'lab' : 'workspace') +
                ' opened. Undo in the Studio restores your own workspace.'
            : 'Shared lab opened.',
        );
      } catch (e) {
        tell((e as Error).message, true);
      }
    };
    void open();
    const changed = () => void open();
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [tell]);
  useEffect(() => {
    if (!ready) return;
    setAutosaveOK(false);
    if (restoreFailed.current) {
      restoreFailed.current = false;
      return;
    }
    const write = () => {
      try {
        autosave(exp);
        setAutosaveOK(true);
      } catch (e) {
        setAutosaveOK(false);
        tell((e as Error).message, true);
      }
    };
    const id = setTimeout(write, 250);
    window.addEventListener('pagehide', write);
    return () => {
      clearTimeout(id);
      window.removeEventListener('pagehide', write);
    };
  }, [exp, ready, tell]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyP') {
        if ((e.target as HTMLElement).closest('input,textarea,select,dialog')) return;
        e.preventDefault();
        setPresenting((on) => !on);
        return;
      }
      if (!(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'k' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setSearching((open) => !open);
        return;
      }
      if (k === 's') {
        e.preventDefault();
        setDraft(exp.title);
        setPanel('save');
        return;
      }
      if ((e.target as HTMLElement).closest('input,textarea,select,dialog')) return;
      if (k === 'z' || k === 'y') {
        e.preventDefault();
        if (k === 'y' || e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [exp.title, undo, redo]);
  const node = exp.nodes.find((n) => n.id === exp.selected && n.domain === exp.domain);
  const walking = exp.instruments?.monitor === 'chain';
  const convolving = exp.instruments?.monitor === 'convolution';
  // An open challenge hides everything that would print the mystery signal's values.
  const challenge = openChallenge(exp),
    secret = challenge !== undefined;
  const predicting =
    secret ||
    (walking && exp.instruments?.chainMode === 'predict') ||
    (convolving && exp.instruments?.convolutionMode === 'predict');
  const stages = useMemo(
    () => (walking && node ? chainStages(exp.nodes, node.id) : []),
    [walking, exp.nodes, node],
  );
  const inspected =
    stages.find((stage) => stage.node.id === exp.instruments?.chainStage)?.node ??
    stages[0]?.node ??
    node;
  const inspectorExp =
    inspected && inspected.id !== exp.selected ? { ...exp, selected: inspected.id } : exp;
  const monitorRef = useRef<HTMLDivElement>(null);
  function openChain() {
    display({ ...exp.instruments, monitor: 'chain' });
    monitorRef.current?.scrollIntoView({ block: 'start' });
  }
  function openWorkedChain() {
    const next = foundationExperiment(
      'transformations',
      foundationDefaults('transformations', exp.domain),
    );
    commit({ ...next, instruments: { monitor: 'chain', chainMode: 'explore' } });
    setMobileView('rack');
    tell('Worked chain opened. Undo restores your workspace.');
  }
  const select = (id: string) => {
    perform(() => {
      const next = selectSignal(exp, id);
      if (!convolving || next.domain !== exp.domain) return next;
      const chosen = next.nodes.find((n) => n.id === id);
      const previous = currentConvolution(exp);
      if (isConvolutionNode(chosen))
        return showConvolution(
          next,
          chosen,
          previous?.id === id ? exp.instruments?.convolutionPosition : undefined,
        );
      return previous
        ? { ...next, instruments: { ...next.instruments, convolutionTarget: previous.id } }
        : next;
    });
    setMobileView('inspector');
  };
  const params = (p: Params, group?: string) => {
    if (challenge?.target === inspected?.id)
      throw new Error('Submit your prediction before changing the mystery signal.');
    const next = updateParams(exp, inspected!.id, p);
    commit(next, group);
  };
  const add = (g: Generator) =>
    attempt(() => {
      commit(createSource(exp, g, g === 'sequence' ? 'dt' : exp.domain));
      setMobileView('inspector');
    });
  const rename = (id: string, name: string) =>
    perform(() => ({ ...exp, nodes: exp.nodes.map((n) => (n.id === id ? { ...n, name } : n)) }));
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    attempt(() => {
      const next = { ...exp, title: draft.trim() };
      saveExperiment(next);
      if (exp.title !== next.title) commit(next);
      setPanel(null);
      tell('Experiment saved to this browser.');
    });
  };
  const close = () => setPanel(null);
  const learningOpen =
    panel === 'learning' || panel === 'fourier-practice' || panel === 'sampling-lesson';
  useEffect(() => {
    if (learningOpen) return;
    try {
      const progress = readProgress(localStorage);
      const completed = Object.values(progress.records).filter((r) => r.completed).length;
      const started = Object.values(progress.records).some((r) => r.explored || r.attempts > 0);
      setCourse(started ? { completed, next: summarizeProgress(progress).next?.id } : null);
      setWelcome(localStorage.getItem(welcomeKey) === null);
    } catch {
      setCourse(null);
    }
  }, [learningOpen]);
  const dismissWelcome = () => {
    setWelcome(false);
    try {
      localStorage.setItem(welcomeKey, 'dismissed');
    } catch {
      /* The welcome reappears next visit when storage is unavailable. */
    }
  };
  const openLesson = (id?: string, section?: LessonSection, concept?: string) => {
    setLessonTarget((t) => ({ id, section, concept, key: t.key + 1 }));
    setPanel('learning');
  };
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setShortcut('⌘K');
  }, []);
  const loadExample = (id: ExampleId) =>
    attempt(() => {
      const next = buildExample(id);
      commit(next);
      setMobileView('rack');
      close();
      tell('Example opened. Undo restores the previous workspace.');
    });
  const openLessonWorkspace = (id: string) =>
    attempt(() => {
      commit(lessonWorkspace(id));
      setMobileView('rack');
      close();
      tell('Lesson workspace opened. Undo restores the previous workspace.');
      // The Studio is hidden until this renders.
      requestAnimationFrame(() => monitorRef.current?.scrollIntoView({ block: 'start' }));
    });
  const startPresenting = () => {
    if (!learningOpen) close();
    setPresenting(true);
  };
  useEffect(() => {
    if (!presenting) return;
    const root = document.documentElement;
    root.dataset.presenting = 'true';
    window.scrollTo?.({ top: 0 });
    return () => {
      delete root.dataset.presenting;
    };
  }, [presenting]);
  const present = (step: Step) =>
    attempt(() => {
      const next = stepStudio(exp, step);
      if (next === exp) return;
      // Views and positions are display settings, so only a new selection needs an Undo step.
      if (next.selected === exp.selected) display(next.instruments!);
      else commit(next);
    });
  usePresentationKeys(presenting && !learningOpen, present, () => setPresenting(false));
  const position = presenting ? studioPosition(exp) : null;
  const viewIndex = presentationViews(exp).indexOf(exp.instruments?.monitor ?? 'time');
  const go = (target: SearchTarget) => {
    setSearching(false);
    switch (target.kind) {
      case 'lesson':
        return openLesson(target.lesson, target.section, target.concept);
      case 'example':
        return loadExample(target.example);
      case 'signal':
        close();
        add(target.generator);
        return tell(generatorNames[target.generator] + ' added. Undo removes it.');
      case 'command':
        switch (target.command) {
          case 'studio':
            return close();
          case 'learning':
            return openLesson();
          case 'experiments':
            return openSaved();
          case 'examples':
            return setPanel('examples');
          case 'glossary':
            return setPanel('glossary');
          case 'help':
            return setPanel('help');
          case 'share':
            return setPanel('share');
          case 'present':
            return startPresenting();
          case 'tour':
            close();
            setPresenting(false);
            return setTouring(true);
        }
    }
  };
  const visibleExp = useMemo(() => concealChallenge(exp), [exp]);
  const nextLesson = lessons.find((l) => l.id === course?.next);
  const makeFile = (csv: boolean) =>
    attempt(() => {
      setExporting(false);
      const content = csv ? exportCSV(exp) : exportJSON(exp);
      download(
        content,
        exp.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() + (csv ? '.csv' : '.json'),
        csv ? 'text/csv' : 'application/json',
      );
      tell(csv ? 'CSV data exported.' : 'Experiment JSON exported.');
    });
  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > MAX_EXPERIMENT_BYTES) throw new Error('Experiment files must be at most 2 MiB.');
      const next = parseExperiment(await file.text());
      commit(next);
      close();
      tell('Experiment imported.');
    } catch (e) {
      tell((e as Error).message, true);
    } finally {
      if (upload.current) upload.current.value = '';
    }
  };
  const editOp = (value: number) =>
    perform(() => {
      const nodes = exp.nodes.map((n) =>
        n.id === inspected?.id && n.expression.kind === 'unary'
          ? { ...n, expression: { ...n.expression, value } }
          : n,
      );
      validateGraph(nodes);
      return { ...exp, nodes };
    });
  return (
    <PlotScale value={presenting ? PRESENTING_SCALE : 1}>
      <header className="app-bar">
        <div className="brand">
          <Logomark />
          <span>Phaseform</span>
        </div>
        <div className="brand-rule" />
        <nav aria-label="Main navigation">
          <button className={!learningOpen && panel !== 'experiments' ? 'current' : ''} onClick={close}>
            <PanelsTopLeft />
            Studio
          </button>
          <button className={panel === 'experiments' ? 'current' : ''} onClick={openSaved}>
            <FolderOpen />
            Experiments
          </button>
          <button className={learningOpen ? 'current' : ''} onClick={() => openLesson()}>
            <BookOpen />
            Learning lab
          </button>
        </nav>
        <button
          className="search-trigger"
          aria-label="Search lessons, terms, signals and examples"
          aria-keyshortcuts="Meta+K Control+K"
          title={'Search (' + shortcut + ')'}
          onClick={() => setSearching(true)}
        >
          <Search size={15} aria-hidden="true" />
          <span>
            Search<span className="search-more"> lessons, terms and signals</span>
          </span>
          <kbd>{shortcut}</kbd>
        </button>
        <div className="top-right">
          <span>
            <Monitor size={15} /> Local workspace
          </span>
          <button
            className="icon-btn present-toggle"
            title="Presentation mode (Alt / ⌥ + P)"
            aria-label="Presentation mode"
            aria-keyshortcuts="Alt+P"
            onClick={startPresenting}
          >
            <PresentationIcon size={19} />
          </button>
          <button
            className="icon-btn"
            title="Studio help"
            aria-label="Studio help"
            onClick={() => setPanel('help')}
          >
            <CircleHelp size={19} />
          </button>
        </div>
      </header>
      <main
        className="shell"
        hidden={learningOpen}
        data-controls={presenting ? (presentingControls ? 'open' : 'closed') : undefined}
      >
        {presenting && !learningOpen && (
          <>
            <PresentationBar
              title={exp.title}
              position={
                viewNames[exp.instruments?.monitor ?? 'time'] +
                (position ? ` · ${position.label} ${position.index} of ${position.count}` : '')
              }
              vertical="view"
              step={present}
              exit={() => setPresenting(false)}
              controls={{
                open: presentingControls,
                toggle: () => setPresentingControls((open) => !open),
              }}
            />
            {node && (
              <p className="presentation-caption">
                <i style={{ background: node.color }} aria-hidden="true" />
                <strong>{node.name}</strong>
                {!predicting && viewIndex < 3 && <code>{equation(exp.nodes, node.id)}</code>}
              </p>
            )}
          </>
        )}
        <div className="hero">
          <div>
            <div className="context-line">
              <span className="small-rule" />
              Signals &amp; systems laboratory
            </div>
            <h1>Signal Studio</h1>
            <p>Construct, transform, and inspect signals in real time.</p>
            {course && (!welcome || viaLink) && (
              <button
                className="course-chip"
                onClick={() => openLesson(nextLesson?.id)}
                title={nextLesson ? 'Continue with ' + nextLesson.title : 'Review the guided course'}
              >
                <GraduationCap size={15} />
                <span>Guided course</span>
                <span className="course-chip-meter" aria-hidden="true">
                  <i style={{ width: (100 * course.completed) / lessons.length + '%' }} />
                </span>
                <b>
                  {course.completed}/{lessons.length}
                </b>
                <span className="course-chip-next">
                  {nextLesson ? 'Continue: ' + nextLesson.title : 'Review lessons'}
                </span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>
          <div className="hero-actions">
            <div className="history-pair">
              <button
                className="icon-btn"
                disabled={!history.past.length}
                onClick={undo}
                aria-label="Undo"
                title="Undo"
              >
                <Undo2 size={16} />
              </button>
              <button
                className="icon-btn"
                disabled={!history.future.length}
                onClick={redo}
                aria-label="Redo"
                title="Redo"
              >
                <Redo2 size={16} />
              </button>
            </div>
            <div className="export-wrap">
              <button
                className="button"
                aria-expanded={exporting}
                onClick={() => setExporting(!exporting)}
              >
                <Download size={15} />
                Export
                <ChevronDown size={13} />
              </button>
              {exporting && (
                <>
                  <button
                    className="dismiss-menu"
                    aria-label="Close export menu"
                    onClick={() => setExporting(false)}
                  />
                  <div className="popover">
                    <button
                      disabled={secret}
                      title={secret ? 'The file would show the hidden values' : undefined}
                      onClick={() => makeFile(false)}
                    >
                      <FileCode2 />
                      Experiment JSON
                    </button>
                    <button onClick={() => makeFile(true)}>
                      <FileSpreadsheet />
                      Waveform CSV
                    </button>
                    <button
                      onClick={() => {
                        setExporting(false);
                        upload.current?.click();
                      }}
                    >
                      <Upload />
                      Import JSON
                    </button>
                  </div>
                </>
              )}
            </div>
            <button className="button" title="Share as a link" onClick={() => setPanel('share')}>
              <Link2 size={15} />
              Share
            </button>
            <button className="primary save-button" onClick={showSave}>
              <Save size={16} />
              <span>
                Save<span className="wide-only"> experiment</span>
              </span>
            </button>
          </div>
        </div>
        {welcome && !viaLink && (
          <Welcome
            startCourse={() => {
              dismissWelcome();
              openLesson(lessons[0].id);
            }}
            startTour={() => {
              dismissWelcome();
              setTouring(true);
            }}
            dismiss={dismissWelcome}
          />
        )}
        <div className="experiment-bar">
          <div className="exp-info">
            <div className="experiment-icon">
              <AudioLines size={17} />
            </div>
            <span className="experiment-label">Experiment</span>
            <button
              className="experiment-name"
              title="Rename experiment"
              onClick={() => {
                setDraft(exp.title);
                setPanel('rename');
              }}
            >
              {exp.title}
              <Pencil size={12} />
            </button>
          </div>
          <div className="experiment-views">
            <ExamplesButton open={() => setPanel('examples')} />
            <div className="domain-switch" aria-label="Signal domain">
              {(['ct', 'dt'] as const).map((d) => (
                <button
                  aria-pressed={exp.domain === d}
                  onClick={() => {
                    if (d !== exp.domain)
                      perform(() => {
                        const next = setDomain(exp, d);
                        return d === 'dt' && exp.instruments?.monitor === 'sampling'
                          ? { ...next, instruments: { ...next.instruments, monitor: 'time' } }
                          : next;
                      });
                  }}
                  key={d}
                >
                  {d === 'ct' ? <Waves /> : <ChartNoAxesColumn />}
                  {d === 'ct' ? 'Continuous time' : 'Discrete time'}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="studio-grid" data-mobile-view={mobileView}>
          <div className="mobile-tools" role="group" aria-label="Workspace tools">
            {(['rack', 'library', 'inspector'] as const).map((t) => (
              <button key={t} aria-pressed={t === mobileView} onClick={() => setMobileView(t)}>
                {{ rack: 'Signal rack', library: 'Signal library', inspector: 'Inspector' }[t]}
              </button>
            ))}
          </div>
          <Library
            add={add}
            openImport={() => setPanel('samples-import')}
            addComplex={() =>
              attempt(() => {
                commit(createComplexPair(exp));
                setMobileView('inspector');
              })
            }
          />
          <div className="central" ref={monitorRef}>
            {exp.instruments?.challenge && challengeTarget(exp) && (
              <ChallengePanel
                key={exp.instruments.challenge.target + exp.instruments.challenge.prompt}
                exp={exp}
                submit={(answers) => perform(() => submitChallenge(exp, answers))}
                overlay={() =>
                  attempt(() => {
                    commit(overlayPrediction(exp));
                    tell('Your prediction is now a second signal in the rack.');
                  })
                }
                finish={() => perform(() => closeChallenge(exp))}
                select={(id) => perform(() => selectSignal(exp, id))}
              />
            )}
            <Instruments
              locked={secret}
              openWorkspaceLesson={(id) => openLesson(id)}
              exp={exp}
              node={node}
              onView={(view) => perform(() => ({ ...exp, view }))}
              onSettings={display}
              onCommit={commit}
              openFourierPractice={() => setPanel('fourier-practice')}
              openSamplingLesson={() => setPanel('sampling-lesson')}
              openTheory={openLesson}
              suspended={panel !== null}
              selectTarget={(id) => perform(() => selectSignal(exp, id))}
              openWorkedChain={openWorkedChain}
              inspect={(id, x) =>
                perform(() => {
                  if (!validCoordinate(x, exp.domain))
                    throw new Error(
                      'This transformed coordinate is outside the supported probe range of ±10¹².',
                    );
                  const next = selectSignal(exp, id);
                  return {
                    ...next,
                    instruments: {
                      ...exp.instruments,
                      probe: { ...exp.instruments?.probe, [exp.domain]: x },
                    },
                  };
                })
              }
            />
            <Rack
              predicting={predicting}
              locked={challenge?.target}
              exp={exp}
              select={select}
              visible={(id) => perform(() => toggleVisible(exp, id))}
              rename={rename}
              remove={(id) =>
                perform(() => {
                  const next = removeSignal(exp, id);
                  // A finished challenge ends with the signal it was about.
                  return exp.instruments?.challenge?.target === id ? closeChallenge(next) : next;
                })
              }
            />
          </div>
          <Inspector
            commit={commit}
            report={(m) => tell(m, true)}
            key={inspected?.id ?? 'none'}
            exp={inspectorExp}
            node={inspected}
            walking={walking}
            predicting={predicting}
            hidden={challenge && challenge.target === inspected?.id ? challenge.hidden : undefined}
            learn={openLesson}
            showCode={showCode}
            onShowCode={setShowCode}
            programs={() => studioPrograms(exp, inspected!.id)}
            finish={finish}
            openConvolution={() => {
              if (isConvolutionNode(inspected) && !secret) {
                commit(showConvolution(exp, inspected));
                monitorRef.current?.scrollIntoView({ block: 'start' });
              }
            }}
            onParams={(p, g) => {
              try {
                params(p, g);
              } catch (e) {
                tell((e as Error).message, true);
                if ('segments' in p || 'values' in p) throw e;
              }
            }}
            unary={(op, v) => perform(() => applyUnary(inspectorExp, op, v))}
            binary={(op, id) => perform(() => applyBinary(inspectorExp, op, id))}
            inspect={(id) => (walking ? display({ ...exp.instruments, chainStage: id }) : select(id))}
            editOp={editOp}
            decompose={() =>
              perform(() => {
                const even = applyUnary(inspectorExp, 'even', 1);
                return applyUnary(selectSignal(even, inspected!.id), 'odd', 1);
              })
            }
          />
        </div>
        {!predicting && <Notebook exp={exp} select={select} openChain={openChain} />}
        <footer className="status-bar">
          <span>
            <i className={'status-light ' + (!autosaveOK ? 'pending' : '')} />
            {autosaveOK ? 'Workspace autosaved' : 'Local workspace'}
          </span>
          <span>
            <Radio size={13} />
            {exp.nodes.length} signal{exp.nodes.length !== 1 ? 's' : ''} in workspace
          </span>
        </footer>
      </main>
      <input
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        ref={upload}
        aria-label="Import experiment file"
        onChange={(e) => void importFile(e.target.files?.[0])}
      />
      {(panel === 'save' || panel === 'rename') && (
        <Modal title={panel === 'save' ? 'Save experiment' : 'Rename experiment'} onClose={close}>
          <form
            onSubmit={
              panel === 'save'
                ? save
                : (e) => {
                    e.preventDefault();
                    if (draft.trim()) {
                      commit({ ...exp, title: draft.trim() });
                      close();
                    }
                  }
            }
          >
            <label>
              Experiment name
              <input
                autoFocus
                required
                maxLength={80}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            {panel === 'save' && (
              <p className="muted">
                Save the graph, parameters, and observation window in this browser. Saving under an
                existing name updates that experiment.
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="button" onClick={close}>
                Cancel
              </button>
              <button className="primary" disabled={!draft.trim()}>
                <Save size={15} />
                {panel === 'save' ? 'Save experiment' : 'Save name'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {panel === 'samples-import' && (
        <ImportSamples
          exp={exp}
          close={close}
          load={(next) => {
            commit(next);
            setMobileView('inspector');
            tell('Samples added as an editable sequence.');
          }}
        />
      )}
      {panel === 'share' && (
        <ShareDialog
          exp={exp}
          close={close}
          tryChallenge={(next) => {
            commit(next);
            setMobileView('rack');
            close();
            tell('Challenge opened. Undo returns to your workspace.');
          }}
        />
      )}
      {panel === 'examples' && <Examples close={close} load={loadExample} />}
      {panel === 'experiments' && (
        <Modal title="Experiments" onClose={close} wide>
          <div className="saved-toolbar">
            <button
              className="primary"
              onClick={() => {
                setDraft('Untitled experiment');
                setPanel('new');
              }}
            >
              <FilePlus2 size={16} />
              New experiment
            </button>
            <button className="button" onClick={() => upload.current?.click()}>
              <Upload size={16} />
              Import JSON
            </button>
            <button className="button" onClick={() => setPanel('samples-import')}>
              <Upload size={16} />
              Import sample CSV
            </button>
          </div>
          <div className="eyebrow">Saved in this browser</div>
          {!saved.length ? (
            <div className="saved-empty">
              <HardDrive size={27} />
              <h3>No saved experiments yet</h3>
              <p>Save the current experiment to return to its signals and operations.</p>
            </div>
          ) : (
            <ul className="saved-list">
              {saved.map((s) => (
                <li key={s.id}>
                  <FileText size={18} />
                  <div>
                    <strong>{s.title}</strong>
                    <small>{s.error ? 'Damaged save' : new Date(s.updatedAt).toLocaleString()}</small>
                  </div>
                  <button
                    className="button mini push"
                    onClick={() =>
                      attempt(() => {
                        commit(loadExperiment(s.id));
                        close();
                        tell('Experiment restored.');
                      })
                    }
                  >
                    Open
                  </button>
                  <button
                    className={'icon-btn ' + (deleteId === s.id ? 'danger' : '')}
                    title={deleteId === s.id ? 'Confirm removal' : 'Delete saved experiment'}
                    aria-label={deleteId === s.id ? 'Confirm removal' : 'Delete ' + s.title}
                    onClick={() => {
                      if (deleteId === s.id)
                        attempt(() => {
                          deleteExperiment(s.id);
                          setSaved(listExperiments());
                          setDeleteId(null);
                        });
                      else setDeleteId(s.id);
                    }}
                  >
                    {deleteId === s.id ? <Check size={16} /> : <Trash2 size={16} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
      {panel === 'new' && (
        <Modal title="New experiment" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commit({ ...initialExperiment(), title: draft.trim(), nodes: [], selected: null });
              close();
            }}
          >
            <label>
              Experiment name
              <input
                autoFocus
                required
                maxLength={80}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <button className="primary" disabled={!draft.trim()}>
              Create empty workspace
            </button>
          </form>
        </Modal>
      )}
      {panel === 'help' && (
        <Modal title="Studio guide" onClose={close}>
          <div className="help-actions">
            <button
              className="primary"
              onClick={() => {
                close();
                setTouring(true);
              }}
            >
              <Compass size={15} />
              Take the Studio tour
            </button>
            <button className="button" onClick={() => openLesson()}>
              <GraduationCap size={15} />
              Open the guided course
            </button>
            <button className="button" onClick={() => setPanel('glossary')}>
              <LibraryBig size={15} />
              Glossary
            </button>
          </div>
          <div className="guide">
            <h3>
              <AudioLines />
              Build a signal chain
            </h3>
            <p>
              Add a generator from the library. Select its row in the signal rack to adjust parameters.
              In the inspector, open Operations to transform it or combine it with a second signal. Each
              result gets its own selectable row.
            </p>
            <h3>
              <AudioLines />
              Inspect a result
            </h3>
            <p>
              Use Chain to walk through a signal’s inputs and transformations. Select Predict to choose a
              waveform or check a value before revealing the result. Use Measure to place A and B on the
              waveform. Use Trace to follow a value through its input nodes. Frequency shows the spectrum
              or spectrogram over the current time window. In Workbench, Analysis shows the evidence
              behind symmetry, causality and energy estimates.
            </p>
            <p>
              In Convolution, use rack signals or the worked pair. Flip the kernel at zero, then select
              Flip &amp; slide and drag it across the input. Predict lets you check the signed product
              area or sample sum at the current position.
            </p>
            <p>
              In Sampling, choose a continuous-time rack signal or the adjustable tone. Set the sampling
              rate and predict the apparent frequency in Hz. Check the measured spectrum, then compare
              the original and reconstructed curves between sample instants.
            </p>
            <p>
              Open Examples for six concept investigations, such as a delayed echo and spectral leakage,
              and five real-world signal models: a spoken vowel, an ECG with powerline hum, EEG rhythms,
              FM chirps and a room impulse response.
            </p>
            <h3>
              <Keyboard />
              Keyboard controls
            </h3>
            <dl>
              <div>
                <dt>Save experiment</dt>
                <dd>Ctrl / ⌘ + S</dd>
              </div>
              <div>
                <dt>Undo</dt>
                <dd>Ctrl / ⌘ + Z</dd>
              </div>
              <div>
                <dt>Redo</dt>
                <dd>Ctrl / ⌘ + Shift + Z</dd>
              </div>
              <div>
                <dt>Search everything</dt>
                <dd>Ctrl / ⌘ + K</dd>
              </div>
              <div>
                <dt>Presentation mode</dt>
                <dd>Alt / ⌥ + P</dd>
              </div>
              <div>
                <dt>Presenting: signal, stage or slide</dt>
                <dd>← →</dd>
              </div>
              <div>
                <dt>Presenting: view or lesson</dt>
                <dd>↑ ↓</dd>
              </div>
              <div>
                <dt>End the presentation</dt>
                <dd>Esc</dd>
              </div>
            </dl>
            <h3>
              <GraduationCap />
              Learn the math
            </h3>
            <p>
              Learn the math opens the exact concept behind the current view or signal. In a lesson,
              Experiment in Studio opens a matching workspace with one thing to try. Code &amp; Math in
              the inspector turns the selected signal into Python, MATLAB and LaTeX.
            </p>
            <h3>
              <PresentationIcon />
              Present to a class
            </h3>
            <p>
              Presentation mode enlarges the plots and hides everything else. Arrow keys and presentation
              clickers step through signals and views, or through the slides of a lesson. Select Controls
              to change parameters while you present.
            </p>
            <h3>
              <Link2 />
              Share a link or a challenge
            </h3>
            <p>
              Share copies the whole workspace into a link. An instructor challenge hides chosen values
              until the student submits a prediction. In a lesson, Share this lab keeps the current
              control settings.
            </p>
            <h3>
              <HardDrive />
              Move an experiment
            </h3>
            <p>
              Export JSON to transfer an editable experiment between browsers. CSV contains the waveform
              values for the current observation window.
            </p>
          </div>
        </Modal>
      )}
      {learningOpen && (
        <Learning
          initialActivity={
            panel === 'fourier-practice'
              ? 'dft-practice'
              : panel === 'sampling-lesson'
                ? 'sampling'
                : undefined
          }
          initialLesson={lessonTarget.id}
          initialSection={lessonTarget.section}
          initialConcept={lessonTarget.concept}
          initialSettings={lessonTarget.settings}
          openWorkspace={openLessonWorkspace}
          presenting={presenting}
          startPresenting={startPresenting}
          stopPresenting={() => setPresenting(false)}
          requestKey={lessonTarget.key}
          close={close}
          load={(next) => {
            commit(next);
            close();
          }}
          current={visibleExp}
        />
      )}
      {panel === 'glossary' && <Glossary close={close} openLesson={(id) => openLesson(id)} />}
      {touring && <Tour close={() => setTouring(false)} />}
      {searching && <CommandPalette close={() => setSearching(false)} run={go} />}
      {toast && (
        <div className={'toast ' + (toast.error ? 'error' : '')} role={toast.error ? 'alert' : 'status'}>
          {toast.error ? <CircleAlert size={17} /> : <Check size={17} />}
          <span>{toast.text}</span>
          <button className="icon-btn" aria-label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={14} />
          </button>
        </div>
      )}
    </PlotScale>
  );
}
