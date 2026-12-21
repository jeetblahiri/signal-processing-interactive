import { useMemo } from 'react';
import { FlaskConical } from 'lucide-react';
import { buildExample, exampleCategories, examples, type ExampleId } from '../../lib/workspace/examples';
import { sampleForPlot } from '../../lib/signal-engine/visualization';
import { Modal } from './Modal';
function ExamplePreview({ id }: { id: ExampleId }) {
  const glyph = useMemo(() => {
    const exp = buildExample(id),
      { xMin, xMax, yMin, yMax } = exp.view;
    const data = sampleForPlot(exp.nodes, exp.selected!, xMin, xMax, 401);
    const px = (x: number) => 2 + (196 * (x - xMin)) / (xMax - xMin),
      py = (y: number) => 3 + (42 * (yMax - y)) / (yMax - yMin);
    return {
      baseline: py(0),
      d: data
        .map((p, i) =>
          exp.domain === 'dt'
            ? 'M' + px(p.x).toFixed(2) + ',' + py(0).toFixed(2) + 'V' + py(p.y).toFixed(2)
            : (i ? 'L' : 'M') + px(p.x).toFixed(2) + ',' + py(p.y).toFixed(2),
        )
        .join(' '),
    };
  }, [id]);
  return (
    <svg className="example-preview" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true">
      <path d={'M0 ' + glyph.baseline + 'H200'} stroke="#56576e" strokeDasharray="3 4" />
      <path
        d={glyph.d}
        stroke="currentColor"
        strokeWidth={1.6}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export default function Examples({ close, load }: { close: () => void; load: (id: ExampleId) => void }) {
  return (
    <Modal title="Example experiments" onClose={close} wide>
      <p className="muted examples-lead">
        Open an editable graph to investigate a question. Undo returns to your previous workspace.
      </p>
      {exampleCategories.map((category) => (
        <section key={category.id} className="example-group" aria-labelledby={'examples-' + category.id}>
          <h3 id={'examples-' + category.id}>{category.title}</h3>
          <p className="muted">{category.lead}</p>
          <div className="example-cards">
            {examples
              .filter((ex) => ex.category === category.id)
              .map((ex) => (
                <button
                  type="button"
                  key={ex.id}
                  className="example-card"
                  aria-label={'Open ' + ex.title}
                  onClick={() => load(ex.id)}
                >
                  <ExamplePreview id={ex.id} />
                  <div className="example-copy">
                    <small>
                      {ex.domain === 'ct' ? 'Continuous time' : 'Discrete time'}
                      {ex.listenSpeed === 1 ? ' · plays in real time' : ''}
                    </small>
                    <h3>{ex.title}</h3>
                    <p>{ex.question}</p>
                    <span>{ex.action}</span>
                  </div>
                </button>
              ))}
          </div>
        </section>
      ))}
    </Modal>
  );
}
export function ExamplesButton({ open }: { open: () => void }) {
  return (
    <button className="examples-button" onClick={open}>
      <FlaskConical size={14} />
      Examples
    </button>
  );
}
