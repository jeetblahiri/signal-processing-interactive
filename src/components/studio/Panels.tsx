import { useState, useMemo, type CSSProperties } from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  Layers3,
  MoreHorizontal,
  Pencil,
  Trash2,
  Braces,
  ListTree,
  Table2,
  Gauge,
  Columns2,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Circle,
} from 'lucide-react';
import { equation, sample } from '../../lib/signal-engine/index';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types';
import { WaveGlyph, nodeType } from './catalog';
import { fmt } from './Inspector';
import { Modal } from './Modal';
import Compare from './Compare';
import AnalysisEvidence from './AnalysisEvidence';
import { analyzeWithEvidence } from '../../lib/signal-engine/analysis';

type RackProps = {
  predicting?: boolean;
  /** The mystery signal of an open challenge, which cannot be removed or renamed. */
  locked?: string;
  exp: Experiment;
  select: (id: string) => void;
  visible: (id: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
};
export function Rack({ exp, select, visible, rename, remove, predicting = false, locked }: RackProps) {
  const [menu, setMenu] = useState<string | null>(null),
    [editing, setEditing] = useState<SignalNode | null>(null),
    [name, setName] = useState('');
  const nodes = exp.nodes.filter((n) => n.domain === exp.domain);
  const [comparing, setComparing] = useState(false);
  return (
    <section className="panel rack">
      <header className="panel-head">
        <span className="head-icon">
          <Layers3 size={17} />
        </span>
        <h2>Signal rack</h2>
        <span className="count-pill">{nodes.length}</span>
        <button
          className="compare-btn push"
          disabled={nodes.length < 2 || predicting}
          title="Compare side by side"
          aria-label="Compare side by side"
          onClick={() => setComparing(true)}
        >
          <Columns2 size={15} />
          Compare
        </button>
      </header>
      <div className="rack-list">
        {nodes.length === 0 && (
          <p className="empty-note">Choose a generator from the library to add your first signal.</p>
        )}
        {nodes.map((n, i) => (
          <div
            key={n.id}
            className={
              'rack-row ' + (exp.selected === n.id ? 'active ' : '') + (n.visible ? '' : 'hidden-trace')
            }
            style={{ '--trace': n.color } as CSSProperties}
          >
            <button
              className="rack-select"
              onClick={() => select(n.id)}
              aria-label={'Inspect ' + n.name}
              aria-pressed={exp.selected === n.id}
            >
              <small className="channel">CH {String(i + 1).padStart(2, '0')}</small>
              <span className="rack-glyph">
                {n.expression.kind === 'source' ? (
                  <WaveGlyph generator={n.expression.generator} />
                ) : (
                  <GitMerge size={18} />
                )}
              </span>
              <span className="rack-name">{n.name}</span>
              {!predicting && <span className="rack-equation">{equation(exp.nodes, n.id)}</span>}
            </button>
            <button
              className="icon-btn"
              aria-label={(n.visible ? 'Hide ' : 'Show ') + n.name}
              title={(n.visible ? 'Hide ' : 'Show ') + n.name}
              onClick={() => visible(n.id)}
            >
              {n.visible ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
            <div className="rack-menu">
              <button
                className="icon-btn"
                aria-label={'Options for ' + n.name}
                aria-expanded={menu === n.id}
                onClick={() => setMenu(menu === n.id ? null : n.id)}
              >
                <MoreHorizontal size={17} />
              </button>
              {menu === n.id && (
                <>
                  <button
                    aria-label="Close signal options"
                    className="dismiss-menu"
                    onClick={() => setMenu(null)}
                  />
                  <div className="popover small">
                    <button
                      disabled={n.id === locked}
                      onClick={() => {
                        setName(n.name);
                        setEditing(n);
                        setMenu(null);
                      }}
                    >
                      <Pencil size={14} />
                      Rename
                    </button>
                    <button
                      disabled={n.id === locked}
                      onClick={() => {
                        setMenu(null);
                        remove(n.id);
                      }}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {comparing && <Compare exp={exp} close={() => setComparing(false)} />}
      {editing && (
        <Modal title="Rename signal" onClose={() => setEditing(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                rename(editing.id, name.trim());
                setEditing(null);
              }
            }}
          >
            <label>
              Signal name
              <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="primary" disabled={!name.trim()}>
              Save name
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
const tabs = [
  { label: 'Equations', icon: Braces },
  { label: 'Operation graph', icon: ListTree },
  { label: 'Analysis', icon: Gauge },
  { label: 'Samples', icon: Table2 },
];
export function Notebook({
  exp,
  select,
  openChain,
}: {
  exp: Experiment;
  select: (id: string) => void;
  openChain: () => void;
}) {
  const [tab, setTab] = useState('Equations'),
    [open, setOpen] = useState(true),
    [page, setPage] = useState(0);
  const nodes = exp.nodes.filter((n) => n.domain === exp.domain),
    active = nodes.find((n) => n.id === exp.selected);
  const report = useMemo(
    () =>
      tab === 'Analysis' && active
        ? analyzeWithEvidence(exp.nodes, active.id, exp.view.xMin, exp.view.xMax)
        : null,
    [tab, active, exp.nodes, exp.view.xMin, exp.view.xMax],
  );
  const measurements = report?.analysis;
  const points = useMemo(
    () =>
      tab === 'Samples' && active
        ? sample(exp.nodes, active.id, exp.view.xMin, exp.view.xMax, exp.view.samples ?? 1025)
        : [],
    [tab, active, exp.nodes, exp.view.xMin, exp.view.xMax, exp.view.samples],
  );
  const last = Math.max(0, Math.ceil(points.length / 8) - 1),
    shown = Math.min(page, last);
  return (
    <section className="panel notebook">
      <header className="notebook-head">
        <div className="notebook-title">
          <Activity size={16} />
          <h2>Workbench</h2>
        </div>
        <div className="notebook-tabs" role="group" aria-label="Workbench views">
          {tabs.map((t) => (
            <button
              aria-pressed={tab === t.label && open}
              key={t.label}
              onClick={() => {
                setTab(t.label);
                setOpen(true);
              }}
            >
              <t.icon size={15} />
              {t.label}
            </button>
          ))}
        </div>
        <button
          aria-label={open ? 'Collapse workbench' : 'Expand workbench'}
          className="icon-btn push"
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </header>
      {open && (
        <div className="notebook-body">
          {!active ? (
            <p className="empty-note">Select a signal to inspect its equations and numerical results.</p>
          ) : tab === 'Equations' ? (
            <div className="eq-grid">
              {nodes.map((n) => (
                <button
                  onClick={() => select(n.id)}
                  className={'eq-card ' + (n.id === exp.selected ? 'current' : '')}
                  key={n.id}
                >
                  <div>
                    <i style={{ background: n.color }} />
                    {n.name}
                  </div>
                  <code>{equation(exp.nodes, n.id)}</code>
                </button>
              ))}
            </div>
          ) : tab === 'Operation graph' ? (
            <>
              <button className="button mini graph-walk" onClick={openChain}>
                <ListTree size={15} />
                Step through selected chain
              </button>
              <ol className="graph-list">
                {nodes.map((n) => {
                  const e = n.expression;
                  const parent = (id: string) => exp.nodes.find((v) => v.id === id)?.symbol;
                  return (
                    <li key={n.id}>
                      <button
                        onClick={() => select(n.id)}
                        className={n.id === exp.selected ? 'current' : ''}
                      >
                        <Circle size={11} fill={n.color} color={n.color} />
                        <strong>{n.symbol}</strong>
                        {n.name}
                        <span>
                          {e.kind === 'source'
                            ? 'Generate ' + nodeType(n)
                            : e.kind === 'unary'
                              ? nodeType(n) + ' of ' + parent(e.input)
                              : nodeType(n) + ' of ' + parent(e.left) + ' and ' + parent(e.right)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : tab === 'Analysis' && measurements ? (
            <>
              <p className="analysis-caption">
                <b>{active.name}</b> · Observation interval [{fmt(exp.view.xMin)}, {fmt(exp.view.xMax)}]{' '}
                {exp.domain === 'ct' ? 's' : 'samples'}
              </p>
              <dl className="analysis-grid">
                {Object.entries({
                  'Window energy': fmt(measurements.energy, 5),
                  'Window mean power': fmt(measurements.power, 5),
                  Periodicity: measurements.period,
                  Symmetry: measurements.symmetry,
                  Causality: measurements.causality,
                  Classification: measurements.classification,
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {report && <AnalysisEvidence exp={exp} node={active} report={report} />}
            </>
          ) : (
            <>
              <div className="sample-head">
                <strong>{active.name}</strong>
                <span>
                  {points.length} {exp.domain === 'ct' ? 'display samples' : 'indices'}
                </span>
                <button
                  className="button mini push"
                  disabled={shown === 0}
                  onClick={() => setPage(shown - 1)}
                >
                  Previous
                </button>
                <span>
                  {shown + 1} / {last + 1}
                </span>
                <button
                  className="button mini"
                  disabled={shown >= last}
                  onClick={() => setPage(shown + 1)}
                >
                  Next
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>{exp.domain === 'ct' ? 'Time (s)' : 'Index n'}</th>
                    <th>Amplitude</th>
                  </tr>
                </thead>
                <tbody>
                  {points.slice(shown * 8, shown * 8 + 8).map((p) => (
                    <tr key={p.x}>
                      <td>{fmt(p.x, 6)}</td>
                      <td>{fmt(p.y, 6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </section>
  );
}
