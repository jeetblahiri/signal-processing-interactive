import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  equationPrograms,
  programFile,
  studioPrograms,
  systemPrograms,
} from '../src/lib/export/index.ts';
import { identifiers } from '../src/lib/export/graph.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { generators } from '../src/lib/signal-engine/generators.ts';
import type {
  Domain,
  Experiment,
  Generator,
  Params,
  SignalNode,
  UnaryOp,
} from '../src/lib/signal-engine/types.ts';
import { signalInput, observeEquation, type EquationModel } from '../src/lib/systems/lti.ts';
import {
  amplitudeSpectrum,
  defaultFrequencySettings,
  frequencyRecord,
  spectrogram,
} from '../src/lib/transforms/studio-frequency.ts';
import { createChallenge, submitChallenge } from '../src/lib/workspace/challenge.ts';
import {
  applyBinary,
  applyUnary,
  createSource,
  initialExperiment,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { buildExample, examples } from '../src/lib/workspace/examples.ts';

/** Runs exported scripts with a stand-in for matplotlib and returns the named arrays. */
const driver = `
import json, sys, types, warnings
warnings.simplefilter("error")
class Anything:
    def __getattr__(self, name): return lambda *a, **k: (Anything(), (Anything(), Anything())) if name == "subplots" else Anything()
package, plot = types.ModuleType("matplotlib"), Anything()
package.pyplot = plot
sys.modules["matplotlib"], sys.modules["matplotlib.pyplot"] = package, plot
import numpy as np
out = []
for job in json.load(sys.stdin):
    space = {"print": lambda *a: None}
    try:
        exec(compile(job["code"], job["label"], "exec"), space)
        out.append({k: np.asarray(space[k], dtype=float).ravel().tolist() for k in job["names"]})
    except Exception as e:
        out.append({"error": repr(e)})
json.dump(out, sys.stdout)
`;
const python = [
  process.env.PHASEFORM_PYTHON,
  'python3',
  'python3.13',
  'python3.12',
  'python3.11',
  '/usr/bin/python3',
]
  .filter((p): p is string => Boolean(p))
  .find((p) => spawnSync(p, ['-c', 'import numpy, scipy.signal']).status === 0);
const skip = python
  ? false
  : 'No Python with NumPy and SciPy here. Set PHASEFORM_PYTHON to run this test.';

type Job = { label: string; code: string; names: string[] };
function run(jobs: Job[]): Record<string, number[]>[] {
  const result = spawnSync(python!, ['-c', driver], {
    input: JSON.stringify(jobs),
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout) as Record<string, number[]>[];
  out.forEach((o, i) =>
    assert.equal(o.error, undefined, jobs[i].label + '\n' + o.error + '\n' + jobs[i].code),
  );
  return out;
}
function close(actual: number[], expected: number[], tolerance: number, label: string) {
  assert.equal(actual.length, expected.length, label);
  const scale = Math.max(1, ...expected.map(Math.abs));
  actual.forEach((v, i) =>
    assert.ok(
      Math.abs(v - expected[i]) <= tolerance * scale,
      `${label} [${i}]: ${v} and ${expected[i]}`,
    ),
  );
}

const empty = (domain: Domain): Experiment => ({
  ...initialExperiment(),
  nodes: [],
  selected: null,
  domain,
  view:
    domain === 'ct'
      ? { xMin: -2.013, xMax: 2.5, yMin: -2, yMax: 2, samples: 513 }
      : { xMin: -20.5, xMax: 21, yMin: -2, yMax: 2 },
});
const make = (g: Generator, domain: Domain, params: Params = {}) => {
  const exp = createSource(empty(domain), g, domain);
  return updateParams(exp, exp.selected!, params);
};

/** Every generator with its defaults and with awkward values. */
function sourceCases(): [string, Experiment][] {
  const list: [string, Experiment][] = [];
  for (const domain of ['ct', 'dt'] as const)
    for (const g of generators) {
      if (g === 'sequence' && domain === 'ct') continue;
      const exp = make(g, domain),
        p = (exp.nodes[0].expression as { params: Params }).params;
      list.push([`${g} ${domain}`, exp]);
      const odd: Params = {};
      if ('amplitude' in p) odd.amplitude = g.endsWith('Noise') ? 0.7 : -1;
      if ('center' in p) odd.center = domain === 'dt' ? -3 : -0.35;
      if ('phase' in p) odd.phase = -37;
      if ('phase2' in p) Object.assign(odd, { phase2: 120, amplitude2: -0.4 });
      if ('start' in p) odd.start = 2;
      if ('length' in p) odd.length = 1;
      if ('seed' in p) odd.seed = 65535;
      list.push([`${g} ${domain} with negative values`, updateParams(exp, 's1', odd)]);
      if ('amplitude' in p)
        list.push([`${g} ${domain} silent`, updateParams(exp, 's1', { amplitude: 0 })]);
    }
  list.push([
    'rectangle edges',
    {
      ...make('rectangle', 'ct', { width: 2, center: 0 }),
      view: { xMin: -2, xMax: 2, yMin: -1, yMax: 1, samples: 513 },
    },
  ]);
  list.push(['causal exponential', make('dampedSine', 'ct', { frequency: 0, phase: 90, decay: 1 })]);
  return list;
}
function operationCases(): [string, Experiment][] {
  const w = { min: -2, max: 1.5, cells: 37 },
    dw = { min: -7, max: 6, cells: 14 };
  const ops: [Domain, UnaryOp, number, object?][] = [
    ['ct', 'gain', -2.5],
    ['ct', 'gain', 0],
    ['ct', 'offset', -0.5],
    ['ct', 'shift', -0.75],
    ['ct', 'reverse', 1],
    ['ct', 'scale', -1.5],
    ['ct', 'even', 1],
    ['ct', 'odd', 1],
    ['ct', 'derivative', 0.01],
    ['ct', 'periodize', 0.9, { origin: -0.4 }],
    ['ct', 'integral', -0.3, { window: w }],
    ['dt', 'shift', 3],
    ['dt', 'scale', -2],
    ['dt', 'expand', 3],
    ['dt', 'difference', 1],
    ['dt', 'accumulate', 2, { window: dw }],
    ['dt', 'accumulate', -7, { window: dw }],
    ['dt', 'periodize', 5, { origin: -2 }],
  ];
  const list = ops.map(([domain, op, value, details]): [string, Experiment] => [
    `${op} ${domain}`,
    applyUnary(make('wavePacket', domain, { phase: 30 }), op, value, details),
  ]);
  // Conditions must behave as numbers when they are subtracted, negated or convolved.
  for (const domain of ['ct', 'dt'] as const) {
    const pair = createSource(make('step', domain), 'rectangle', domain);
    for (const op of ['add', 'subtract', 'multiply'] as const)
      list.push([`${op} ${domain}`, applyBinary(pair, op, 's1')]);
    list.push([`convolve ${domain}`, applyBinary(pair, 'convolve', 's1', domain === 'ct' ? w : dw)]);
    list.push([`odd step ${domain}`, applyUnary(make('step', domain), 'odd', 1)]);
  }
  list.push(['difference of steps', applyUnary(make('step', 'dt'), 'difference', 1)]);
  return list;
}
const grid = (exp: Experiment) => {
  const { xMin, xMax, samples = 1025 } = exp.view;
  return exp.domain === 'dt'
    ? Array.from({ length: Math.floor(xMax) - Math.ceil(xMin) + 1 }, (_, i) => Math.ceil(xMin) + i)
    : Array.from({ length: samples }, (_, i) => xMin + ((xMax - xMin) * i) / (samples - 1));
};

test('exported Python reproduces every generator and operation', { skip }, () => {
  const cases = [...sourceCases(), ...operationCases()];
  const out = run(
    cases.map(([label, exp]) => ({
      label,
      code: studioPrograms(exp, exp.selected!).python,
      names: [exp.domain === 'dt' ? 'n' : 't', 'y'],
    })),
  );
  cases.forEach(([label, exp], i) => {
    const f = compile(exp.nodes, exp.selected!),
      x = out[i][exp.domain === 'dt' ? 'n' : 't'];
    close(x, grid(exp), 1e-12, label + ' axis');
    // At a jump, rounding in the last digit of t decides the side, so compare at Python's own t.
    const wrong = x.filter((v, k) => Math.abs(out[i].y[k] - f(v)) > 1e-8 * Math.max(1, Math.abs(f(v))));
    assert.deepEqual(wrong, [], label);
  });
});

test('exported Python reproduces the example workspaces', { skip }, () => {
  const cases = examples.map(({ id }) => {
    const exp = buildExample(id);
    return { ...exp, instruments: { ...exp.instruments, monitor: 'time' as const } };
  });
  const out = run(
    cases.map((exp) => ({
      label: exp.title,
      code: studioPrograms(exp, exp.selected!).python,
      names: [exp.domain === 'dt' ? 'n' : 't', 'y'],
    })),
  );
  cases.forEach((exp, i) => {
    const f = compile(exp.nodes, exp.selected!),
      x = out[i][exp.domain === 'dt' ? 'n' : 't'];
    close(out[i].y, x.map(f), 1e-7, exp.title);
  });
});

test('exported Python reproduces the Studio spectrum and spectrogram', { skip }, () => {
  const cases: { exp: Experiment; label: string }[] = [];
  for (const domain of ['ct', 'dt'] as const)
    for (const window of ['rectangular', 'hann', 'hamming', 'blackman'] as const)
      for (const mode of ['spectrum', 'spectrogram'] as const)
        cases.push({
          label: [domain, window, mode].join(' '),
          exp: {
            ...make('twoTone', domain, { phase: 20 }),
            instruments: {
              monitor: 'frequency',
              frequency: {
                ...defaultFrequencySettings,
                mode,
                window,
                scale: window === 'hann' ? 'db' : 'linear',
                ctCount: 512,
                padding: 2,
                frameLength: mode === 'spectrogram' && domain === 'ct' ? 64 : 0,
              },
            },
          },
        });
  cases.push({
    label: 'single sample',
    exp: {
      ...make('constant', 'dt'),
      view: { xMin: 0, xMax: 0.5, yMin: -1, yMax: 1 },
      instruments: { monitor: 'frequency' },
    },
  });
  const out = run(
    cases.map(({ exp, label }) => ({
      label,
      code: studioPrograms(exp, exp.selected!).python,
      names: ['f', 'amplitude', ...(label.endsWith('gram') ? ['centers'] : [])],
    })),
  );
  cases.forEach(({ exp, label }, i) => {
    const s = exp.instruments!.frequency ?? defaultFrequencySettings;
    const record = frequencyRecord(exp.nodes, exp.selected!, exp.view, s.ctCount);
    if (s.mode === 'spectrum') {
      const a = amplitudeSpectrum(record, s.window, s.padding);
      close(out[i].amplitude, a.amplitudes, 1e-10, label);
      close(
        out[i].f,
        a.amplitudes.map((_, k) => k * a.binSpacing),
        1e-10,
        label,
      );
    } else {
      const map = spectrogram(record, s.window, s.frameLength, s.overlap);
      close(
        out[i].amplitude,
        map.frames.flatMap((f) => f.amplitudes),
        1e-10,
        label,
      );
      close(
        out[i].centers,
        map.frames.map((f) => f.center),
        1e-10,
        label,
      );
    }
  });
});

const models: EquationModel[] = [
  { domain: 'ct', model: { order: 1, tau: 0.6 } },
  { domain: 'ct', model: { order: 2, omega: 3, zeta: 0.25 } },
  { domain: 'ct', model: { order: 2, omega: 3, zeta: 1 } },
  { domain: 'ct', model: { order: 2, omega: 2, zeta: 1.8 } },
  { domain: 'ct', model: { order: 2, omega: 2, zeta: 0 } },
  { domain: 'dt', order: 1, a: 0.7, b: 0.3 },
  { domain: 'dt', order: 1, a: -1.1, b: 0 },
  { domain: 'dt', order: 2, a: 0.9, b: -0.5 },
  { domain: 'dt', order: 2, a: 0.5, b: 0.5 },
  { domain: 'dt', order: 2, a: 0, b: 0 },
];

test('exported Python solves the lab equations from their initial state', { skip }, () => {
  const keys = ['step', 'rectangle', 'triangle', 'decay', 'sine', 'gaussian', 'impulse'];
  const cases = models.flatMap((model) =>
    keys.map((key) => ({ model, key, label: JSON.stringify(model) + ' ' + key })),
  );
  const out = run(
    cases.map(({ model, key, label }) => ({
      label,
      code: equationPrograms([], key, model, 0.8, -1.2, 0.2).python,
      names: ['x', 'y', 'h'],
    })),
  );
  cases.forEach(({ model, key, label }, i) => {
    const seen = observeEquation(signalInput([], model.domain, key), model, 0.8, -1.2);
    const ys = (p: { y: number }[]) => p.map((q) => q.y);
    const dt = model.domain === 'dt';
    close(out[i].x, ys(seen.input), 1e-9, label + ' input');
    // The two solvers treat an input jump inside one 12.5 ms step differently.
    close(out[i].y, ys(seen.response), dt ? 1e-10 : key === 'impulse' ? 0.05 : 5e-3, label + ' output');
    close(out[i].h, ys(seen.impulse), dt ? 1e-10 : 1e-6, label + ' impulse response');
  });
});

const everything = () => {
  const list = [...sourceCases(), ...operationCases()].map(([label, exp]) => ({
    label,
    programs: studioPrograms(exp, exp.selected!),
  }));
  for (const model of models)
    list.push({
      label: JSON.stringify(model),
      programs: equationPrograms([], 'step', model, 0, 1, 0.1),
    });
  for (const s of ['gain', 'square', 'delay', 'advance', 'average', 'clock'] as const)
    list.push({ label: s, programs: systemPrograms([], 'triangle', s) });
  return list;
};

test('every MATLAB and LaTeX program is balanced and free of placeholders', () => {
  for (const { label, programs } of everything())
    for (const language of ['python', 'matlab', 'latex'] as const) {
      const text = programs[language];
      assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/, label + ' ' + language);
      const code = text
        .replace(language === 'python' ? /#.*$|"""[\s\S]*?"""/gm : /(^|\s)% .*$/gm, '$1')
        .replace(/\\[{}]/g, '');
      for (const [open, shut] of ['()', '[]', '{}'])
        // Half-open TeX intervals never appear, so brackets pair up in all three languages.
        assert.equal(
          code.split(open).length,
          code.split(shut).length,
          `${label} ${language} ${open}${shut}`,
        );
      if (language === 'latex') {
        assert.equal(text.split('\\left').length, text.split('\\right').length, label);
        assert.equal(text.split('\\begin{').length, text.split('\\end{').length, label);
        assert.match(text.replace(/%.*$/gm, ''), /^[\x00-\x7f]*$/, label + ' needs no special font');
      }
    }
});

test('LaTeX states the conventions of the Studio', () => {
  const tex = (exp: Experiment) => studioPrograms(exp, exp.selected!).latex;
  assert.match(
    tex(make('sine', 'ct', { amplitude: 0.5, frequency: 3, phase: -45 })),
    /x_\{1\}\(t\) &= 0\.5\\,\\sin\\left\(2\\pi \\cdot 3\\,t - \\tfrac\{45\\pi\}\{180\}\\right\)/,
  );
  assert.match(tex(applyUnary(make('step', 'dt'), 'shift', 2)), /x_\{2\}\[n\] &= x_\{1\}\[n - 2\]/);
  assert.match(tex(make('constant', 'ct', { amplitude: 1e-7 })), /1 \\times 10\^\{-7\}/);
  const spectral = {
    ...make('sine', 'ct'),
    instruments: {
      monitor: 'frequency' as const,
      frequency: { ...defaultFrequencySettings, window: 'hann' as const },
    },
  };
  assert.match(tex(spectral), /w\[m\] &= 0\.5 - 0\.5\\cos/);
});

test('names from an imported file cannot escape a comment or become code', () => {
  const evil = 'x\u2028import os # %{ \n"""\'\\end{align*}';
  const base = make('sine', 'ct');
  const node: SignalNode = { ...base.nodes[0], name: evil, symbol: 'os.system' };
  const programs = studioPrograms({ ...base, title: evil, nodes: [node] }, node.id);
  for (const text of Object.values(programs)) {
    assert.doesNotMatch(text, /\u2028|os\.system/);
    for (const line of text.split('\n').filter((l) => l.includes('import os')))
      assert.match(line, /^\s*[#%]|title\((["']).*\1/, line);
  }
  const names = identifiers([node, { ...node, id: 'b', symbol: 'x₁' }]);
  assert.deepEqual([names.get(node.id), names.get('b')], ['x2', 'x1']);
  assert.equal(programFile('Beating tones — 5 Hz!', 'python'), 'beating_tones_5_hz.py');
  assert.equal(programFile('123 信号', 'matlab'), 'phaseform_signal.m');
});

test('an open challenge has no code until the prediction is submitted', () => {
  const c = createChallenge(make('sine', 'ct'), { target: 's1', hidden: ['frequency'], prompt: 'f?' });
  assert.throws(() => studioPrograms(c, 's1'), /Submit a prediction/);
  assert.match(studioPrograms(submitChallenge(c, { frequency: 1 }), 's1').python, /np\.sin/);
});
