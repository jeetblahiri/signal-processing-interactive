'use client';
import { useMemo } from 'react';
import { analyzeWithEvidence, type AnalysisReport } from '../../lib/signal-engine/analysis.ts';
import type { PairReading } from '../../lib/signal-engine/analysis-evidence.ts';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types.ts';
import './analysis-evidence.css';

type Props = { exp: Experiment; node: SignalNode; report?: AnalysisReport };
const number = (x: number) =>
  Number.isNaN(x)
    ? 'undefined'
    : !Number.isFinite(x)
      ? x < 0
        ? '−∞'
        : '+∞'
      : String(Number(x.toPrecision(7))).replaceAll('-', '−');
function Pair({ pair, node }: { pair: PairReading; node: SignalNode }) {
  const call = (x: number) =>
    node.symbol + (node.domain === 'ct' ? '(' + number(x) + ')' : '[' + number(x) + ']');
  return (
    <code>
      {call(pair.at)} = {number(pair.positive)} · {call(-pair.at)} = {number(pair.negative)}
    </code>
  );
}

export default function AnalysisEvidence({ exp, node, report }: Props) {
  const result = useMemo(
    () => report ?? analyzeWithEvidence(exp.nodes, node.id, exp.view.xMin, exp.view.xMax),
    [report, exp.nodes, node.id, exp.view.xMin, exp.view.xMax],
  );
  const { analysis: a, evidence: v } = result,
    p = v.pairs,
    ct = v.domain === 'ct',
    negative = p.negativeWitness;
  const closed = {
    tone: 'Single-tone closed-form integral',
    twoTone: 'Two-tone product-to-sum integral',
    dampedSine: 'Closed-form damped sinusoid integral',
  };
  const method =
    v.method === 'gauss'
      ? 'Two-point Gaussian quadrature split at signal features'
      : v.method === 'trapezoid'
        ? 'Composite trapezoidal integration'
        : v.method === 'sum'
          ? 'Sum of squared integer samples'
          : closed[v.method];
  function witness(kind: 'even' | 'odd') {
    const diff = kind === 'even' ? p.evenResidual : p.oddResidual,
      failed = diff > p.tolerance;
    const sample = failed ? p[kind] : p.representative;
    if (!sample) return null;
    return (
      <div className="ae-pair" key={kind}>
        <strong>{kind === 'even' ? 'Even test' : 'Odd test'}</strong>
        <Pair pair={sample} node={node} />
        <span>
          {failed ? 'Counterexample' : 'Tested residual'} · max |x(+u) {kind === 'even' ? '−' : '+'}{' '}
          x(−u)| = {number(diff)}
        </span>
      </div>
    );
  }
  return (
    <section className="ae-evidence" aria-label="Analysis evidence">
      <h3>Analysis evidence</h3>
      <div className="ae-block">
        <h4>Parity at opposite coordinates</h4>
        {v.parityConstruction && (
          <p>
            The {v.parityConstruction} decomposition guarantees {v.parityConstruction} symmetry wherever
            the input and its reflection are finite.
          </p>
        )}
        {p.finite ? (
          <>
            <div className="ae-pairs">
              {witness('even')}
              {witness('odd')}
            </div>
            <p>
              {p.finite.toLocaleString('en-US')} finite pair evaluations across the observation window
              and its reflection. The comparison tolerance is {number(p.tolerance)} (10⁻⁸ times the
              largest finite magnitude). A match applies to the tested pairs.
            </p>
            {p.finite < p.tested && (
              <p>{p.tested - p.finite} pair evaluations contain an undefined or overflowing value.</p>
            )}
          </>
        ) : (
          <p>
            {v.baseCount === 0
              ? 'The window contains no integer indices.'
              : 'No finite coordinate pair was available for comparison.'}
          </p>
        )}
      </div>
      <div className="ae-block">
        <h4>Negative-time support</h4>
        {v.sourceSupportRule && (
          <p>
            {v.sourceSupportRule === 'Causal'
              ? 'The source definition gives zero at every negative coordinate.'
              : 'The source definition has nonzero support at negative coordinates.'}
          </p>
        )}
        {negative ? (
          <p>
            Measured{' '}
            <code>
              {node.symbol}
              {ct ? '(' : '['}
              {number(negative.x)}
              {ct ? ')' : ']'} = {number(negative.y)}
            </code>
            .{' '}
            {Math.abs(negative.y) > p.tolerance
              ? 'This value exceeds the comparison tolerance.'
              : 'Its magnitude is within the comparison tolerance.'}
          </p>
        ) : (
          <p>
            {p.negativeCount
              ? 'No finite nonzero value was found at the tested negative coordinates.'
              : 'No negative coordinate was tested.'}
          </p>
        )}
        {p.negativeMin !== null && p.negativeMax !== null && (
          <p>
            Negative probes span {number(p.negativeMin)} to {number(p.negativeMax)}{' '}
            {ct ? 's' : 'in sample index'}, including reflections.
          </p>
        )}
        {!v.sourceSupportRule && (!negative || Math.abs(negative.y) <= p.tolerance) && (
          <p>Behavior outside these probes remains unverified.</p>
        )}
      </div>
      <div className="ae-block">
        <h4>Window energy and normalization</h4>
        <p>
          {method} on [{number(v.min)}, {number(v.max)}]{ct ? ' s' : ''}.{' '}
          {v.method === 'sum'
            ? v.baseCount + ' integer samples.'
            : v.method === 'gauss'
              ? v.energyEvaluations.toLocaleString('en-US') +
                ' quadrature evaluations with ' +
                v.energyFeatures +
                ' feature coordinates.'
              : v.method === 'trapezoid'
                ? v.baseCount.toLocaleString('en-US') + ' uniform points, including both endpoints.'
                : 'The analytical expression supplies the window integral directly.'}
        </p>
        {v.denominator === 0 ? (
          <p>
            The empty sum gives E = 0. Mean power and RMS are undefined because the sample count is zero.
          </p>
        ) : (
          <>
            <p className="ae-formula">
              <code>
                E {v.method === 'gauss' || v.method === 'trapezoid' ? '≈' : '='} {number(a.energy)}
              </code>
              <code>
                P = E / {number(v.denominator)} = {number(a.power)}
              </code>
              <code>RMS = √P = {number(a.rms)}</code>
            </p>
            <p>
              The divisor is the {ct ? 'duration in seconds' : 'number of included integer indices'}.
              These values describe the selected window.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
