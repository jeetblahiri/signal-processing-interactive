import { defaultParams } from '../signal-engine/generators.ts';
import type { Domain, Generator, SignalNode } from '../signal-engine/types.ts';
import {
  equationProbe,
  presetLabels,
  systemNames,
  type EquationModel,
  type System,
} from '../systems/lti.ts';
import { comment, factor, num } from './graph.ts';
import { latexProgram, texAlign, texNumber } from './latex.ts';
import { matlabHeader, matlabSignals } from './matlab.ts';
import { pythonHeader, pythonSignals } from './python.ts';
import type { Programs } from './index.ts';

/**
 * Programs for the Systems lab: the equation of the current filter, driven by the current
 * input from the current initial state.
 */

/** A lab input as a one-signal graph, so it reuses the signal generators. */
export function labInput(nodes: SignalNode[], domain: Domain, key: string) {
  if (key.startsWith('signal:')) {
    const id = key.slice(7);
    if (nodes.some((n) => n.id === id && n.domain === domain)) return { nodes, id };
    key = 'step';
  }
  const node = (generator: Generator, params: Record<string, number>): SignalNode => ({
    id: 'input',
    name: presetLabels[key] ?? 'Input',
    symbol: 'x₁',
    color: '#aa92ff',
    domain,
    visible: true,
    expression: { kind: 'source', generator, params },
  });
  if (!Object.hasOwn(presetLabels, key)) throw new Error('Unknown laboratory input.');
  if (key === 'decay') {
    const { amplitude, rate } = defaultParams('exponential', domain) as Record<string, number>;
    // sin(90°) = 1 turns the damped sine into a causal exponential.
    const params = { amplitude, frequency: 0, phase: 90, decay: -rate, center: 0 };
    return { nodes: [node('dampedSine', params)], id: 'input' };
  }
  const params = defaultParams(key as Generator, domain) as Record<string, number>;
  if (key === 'sine') params.frequency = domain === 'dt' ? 0.125 : 0.5;
  if (key === 'rectangle' && domain === 'ct') Object.assign(params, { width: 1, center: 0.5 });
  return { nodes: [node(key as Generator, params)], id: 'input' };
}

/** Powers of z⁻¹ or s, dropping terms that vanish. */
function polynomial(coefficients: number[], variable: (k: number) => string) {
  return (
    coefficients
      .map((c, k) => ({ c, term: variable(k) }))
      .filter(({ c }) => c !== 0)
      .map(({ c, term }, i) => {
        const size = Math.abs(c),
          body = term ? (size === 1 ? term : texNumber(size) + '\\,' + term) : texNumber(size);
        return (c < 0 ? (i ? ' - ' : '-') : i ? ' + ' : '') + body;
      })
      .join('') || '0'
  );
}
const tidy = (v: number) => Number(v.toPrecision(12));

export function equationPrograms(
  nodes: SignalNode[],
  inputKey: string,
  model: EquationModel,
  y0: number,
  v0: number,
  probe: number,
): Programs {
  const domain = model.domain,
    input = labInput(nodes, domain, inputKey),
    title = 'Differential and difference equations';
  const py = pythonSignals(input.nodes, input.id),
    m = matlabSignals(input.nodes, input.id);
  const stable = equationProbe(model, probe) !== null;
  let python: string[], matlab: string[], rows: string[];
  if (model.domain === 'dt') {
    const den =
      model.order === 1 ? [1, tidy(-model.a)] : [1, tidy(-(model.a + model.b)), tidy(model.a * model.b)];
    const states = model.order === 1 ? [y0] : [y0, v0];
    python = [
      '# y[n] = x[n] - den[1] y[n-1]' + (den.length > 2 ? ' - den[2] y[n-2]' : ''),
      `num, den = [1.0], [${den.map(num).join(', ')}]`,
      'n = np.arange(33, dtype=float)',
      `x = ${py.name}(n)`,
      `zi = signal.lfiltic(num, den, y=[${states.map(num).join(', ')}])  # y[-1]${den.length > 2 ? ', y[-2]' : ''}`,
      'y, _ = signal.lfilter(num, den, x, zi=zi)',
      'h = signal.lfilter(num, den, n == 0)  # impulse response from rest',
      'print("Poles:", np.roots(den))',
      ...(stable
        ? [
            `_, H = signal.freqz(num, den, worN=[2 * np.pi * ${num(probe)}])`,
            `print("Gain at ${num(probe)} cycles/sample:", abs(H[0]))`,
          ]
        : []),
      '',
      'fig, (top, bottom) = plt.subplots(2, 1, sharex=True)',
      'top.stem(n, x, linefmt="C1-", markerfmt="C1o", label="input x[n]")',
      'top.stem(n, y, label="output y[n]")',
      'top.legend()',
      'bottom.stem(n, h, label="impulse response h[n]")',
      'bottom.set_xlabel("Index n")',
      'bottom.legend()',
      'plt.show()',
    ];
    matlab = [
      '% y[n] = x[n] - den(2) y[n-1]' + (den.length > 2 ? ' - den(3) y[n-2]' : ''),
      `num = 1;\nden = [${den.map(num).join(', ')}];`,
      'n = 0:32;',
      `x = ${m.name}(n);`,
      // Direct-form II transposed state that corresponds to the stored outputs.
      den.length > 2
        ? `past = [${num(y0)}, ${num(v0)}];  % y[-1], y[-2]\nzi = [-den(2) * past(1) - den(3) * past(2); -den(3) * past(1)];`
        : `zi = -den(2) * ${factor(y0)};  % from y[-1]`,
      'y = filter(num, den, x, zi);',
      'h = filter(num, den, double(n == 0));  % impulse response from rest',
      "disp('Poles:'), disp(roots(den))",
      ...(stable
        ? [
            `z = exp(1i * 2 * pi * ${num(probe)});`,
            `fprintf('Gain at ${num(probe)} cycles/sample: %g\\n', abs(polyval(num, 1 / z) / polyval(fliplr(den), 1 / z)));`,
          ]
        : []),
      '',
      "subplot(2, 1, 1); stem(n, x); hold on; stem(n, y, 'filled'); hold off;",
      "legend('input x[n]', 'output y[n]');",
      "subplot(2, 1, 2); stem(n, h, 'filled'); legend('impulse response h[n]'); xlabel('Index n');",
    ];
    const history = polynomial(
      den.slice(1).map((c) => -c),
      (k) => `y[n - ${k + 1}]`,
    );
    rows = [
      `y[n] &= x[n]${history === '0' ? '' : history.startsWith('-') ? ' - ' + history.slice(1) : ' + ' + history}`,
      `H(z) &= \\frac{1}{${polynomial(den, (k) => (k ? `z^{-${k}}` : ''))}}, \\quad |z| > ${texNumber(
        Math.max(Math.abs(model.a), model.order === 2 ? Math.abs(model.b) : 0),
      )}`,
      model.order === 1
        ? `h[n] &= ${model.a < 0 ? `(${texNumber(model.a)})` : texNumber(model.a)}^{n}\\,u[n]`
        : model.a === model.b
          ? `h[n] &= (n + 1)\\,p^{n}\\,u[n], \\quad p = ${texNumber(model.a)}`
          : `h[n] &= \\frac{a^{n+1} - b^{n+1}}{a - b}\\,u[n], \\quad a = ${texNumber(model.a)},\\; b = ${texNumber(model.b)}`,
      `y[-1] &= ${texNumber(y0)}${model.order === 2 ? `, \\quad y[-2] = ${texNumber(v0)}` : ''}`,
    ];
  } else {
    const s = model.model;
    const numerator = s.order === 1 ? [1] : [tidy(s.omega ** 2)],
      den = s.order === 1 ? [s.tau, 1] : [1, tidy(2 * s.zeta * s.omega), tidy(s.omega ** 2)];
    const states = s.order === 1 ? [y0] : [y0, v0];
    python = [
      `num, den = [${numerator.map(num).join(', ')}], [${den.map(num).join(', ')}]  # H(s) = num(s) / den(s)`,
      '# State-space form, so the initial conditions are the physical ones.',
      ...(s.order === 1
        ? [`tau = ${num(s.tau)}`, 'system = ([[-1 / tau]], [[1 / tau]], [[1.0]], [[0.0]])']
        : [
            `w0, zeta = ${num(s.omega)}, ${num(s.zeta)}  # rad/s, damping ratio`,
            'system = (\n    [[0.0, 1.0], [-(w0**2), -2 * zeta * w0]],\n    [[0.0], [w0**2]],\n    [[1.0, 0.0]],\n    [[0.0]],\n)',
          ]),
      't = np.linspace(0, 8, 641)',
      `x = ${py.name}(t)`,
      `_, y, _ = signal.lsim(system, x, t, X0=[${states.map(num).join(', ')}])  # y(0)${s.order === 2 ? ", y'(0)" : ''}`,
      '_, h = signal.impulse(system, T=t)  # impulse response from rest',
      'print("Poles:", np.roots(den))',
      ...(stable
        ? [
            `_, H = signal.freqs(num, den, worN=[2 * np.pi * ${num(probe)}])`,
            `print("Gain at ${num(probe)} Hz:", abs(H[0]))`,
          ]
        : []),
      '',
      'fig, (top, bottom) = plt.subplots(2, 1, sharex=True)',
      'top.plot(t, x, label="input x(t)")',
      'top.plot(t, y, label="output y(t)")',
      'top.legend()',
      'bottom.plot(t, h, label="impulse response h(t)")',
      'bottom.set_xlabel("Time t (s)")',
      'bottom.legend()',
      'plt.show()',
    ];
    const drive =
      s.order === 1
        ? `slope = @(t, y) (${m.name}(t) - y) / tau;`
        : `slope = @(t, y) [y(2); w0^2 * (${m.name}(t) - y(1)) - 2 * zeta * w0 * y(2)];`;
    matlab = [
      `num = ${num(numerator[0])};\nden = [${den.map(num).join(', ')}];  % H(s) = num(s) / den(s)`,
      s.order === 1
        ? `tau = ${num(s.tau)};`
        : `w0 = ${num(s.omega)};    % rad/s\nzeta = ${num(s.zeta)};  % damping ratio`,
      't = linspace(0, 8, 641);',
      `x = ${m.name}(t);`,
      drive,
      '% The small step keeps the solver from missing a jump in the input.',
      "options = odeset('RelTol', 1e-6, 'AbsTol', 1e-9, 'MaxStep', 0.0125);",
      `[~, state] = ode45(slope, t, [${states.map(num).join('; ')}], options);`,
      'y = state(:, 1).' + "';",
      '% Impulse response from rest: a unit-area impulse sets the initial state.',
      s.order === 1
        ? '[~, state] = ode45(@(t, y) -y / tau, t, 1 / tau, options);'
        : '[~, state] = ode45(@(t, y) [y(2); -w0^2 * y(1) - 2 * zeta * w0 * y(2)], t, [0; w0^2], options);',
      "h = state(:, 1).';",
      "disp('Poles:'), disp(roots(den))",
      ...(stable
        ? [
            `s = 1i * 2 * pi * ${num(probe)};`,
            `fprintf('Gain at ${num(probe)} Hz: %g\\n', abs(polyval(num, s) / polyval(den, s)));`,
          ]
        : []),
      '',
      "subplot(2, 1, 1); plot(t, x, t, y); legend('input x(t)', 'output y(t)');",
      "subplot(2, 1, 2); plot(t, h); legend('impulse response h(t)'); xlabel('Time t (s)');",
    ];
    rows =
      s.order === 1
        ? [
            `${s.tau === 1 ? '' : texNumber(s.tau) + '\\,'}y'(t) + y(t) &= x(t), \\quad y(0) = ${texNumber(y0)}`,
            `H(s) &= \\frac{1}{${polynomial(den, (k) => ['s', ''][k])}}, \\quad \\operatorname{Re}(s) > ${texNumber(tidy(-1 / s.tau))}`,
            `h(t) &= \\frac{1}{\\tau}\\,e^{-t/\\tau}\\,u(t), \\quad \\tau = ${texNumber(s.tau)}`,
          ]
        : [
            `y''(t) + 2\\zeta\\omega_0\\,y'(t) + \\omega_0^{2}\\,y(t) &= \\omega_0^{2}\\,x(t), \\quad \\omega_0 = ${texNumber(s.omega)},\\; \\zeta = ${texNumber(s.zeta)}`,
            `H(s) &= \\frac{${texNumber(numerator[0])}}{${polynomial(den, (k) => ['s^{2}', 's', ''][k])}}`,
            s.zeta < 1
              ? `h(t) &= \\frac{\\omega_0^{2}}{\\omega_d}\\,e^{-\\zeta\\omega_0 t}\\sin(\\omega_d t)\\,u(t), \\quad \\omega_d = \\omega_0\\sqrt{1 - \\zeta^{2}}`
              : s.zeta === 1
                ? 'h(t) &= \\omega_0^{2}\\,t\\,e^{-\\omega_0 t}\\,u(t)'
                : `h(t) &= \\omega_0^{2}\\,\\frac{e^{p_1 t} - e^{p_2 t}}{p_1 - p_2}\\,u(t), \\quad p_{1,2} = -\\omega_0\\left(\\zeta \\mp \\sqrt{\\zeta^{2} - 1}\\right)`,
            `y(0) &= ${texNumber(y0)}, \\quad y'(0) = ${texNumber(v0)}`,
          ];
  }
  return {
    python: [pythonHeader(title, true), py.code, python.join('\n') + '\n'].join('\n\n'),
    matlab: [matlabHeader(title), m.code, matlab.join('\n') + '\n'].join('\n'),
    latex: inputTex(input.nodes, input.id, title) + '\n' + texAlign(rows.map((row) => ({ row }))),
  };
}

const inputTex = (nodes: SignalNode[], id: string, title: string) =>
  latexProgram(nodes, id, title, { kind: 'waveform', min: 0, max: 1, first: 0, count: 0 });

/** Each system as code for the current sample and as a formula. */
const systems: Record<System, { python: string; matlab: string; tex: string }> = {
  gain: { python: '2 * x(n)', matlab: '2 * x(n)', tex: '2\\,x[n]' },
  square: { python: 'x(n) ** 2', matlab: 'x(n).^2', tex: 'x[n]^{2}' },
  delay: { python: 'x(n - 1)', matlab: 'x(n - 1)', tex: 'x[n - 1]' },
  advance: { python: 'x(n + 1)', matlab: 'x(n + 1)', tex: 'x[n + 1]' },
  average: {
    python: '(x(n) + x(n - 1)) / 2',
    matlab: '(x(n) + x(n - 1)) / 2',
    tex: '\\tfrac{1}{2}\\left(x[n] + x[n - 1]\\right)',
  },
  clock: { python: 'n * x(n)', matlab: 'n .* x(n)', tex: 'n\\,x[n]' },
};

/** The property lab's system applied to its first input over the plotted indices. */
export function systemPrograms(nodes: SignalNode[], inputKey: string, system: System): Programs {
  const input = labInput(nodes, 'dt', inputKey),
    title = 'System ' + systemNames[system],
    s = systems[system];
  const py = pythonSignals(input.nodes, input.id),
    m = matlabSignals(input.nodes, input.id);
  return {
    python: [
      pythonHeader(title, false),
      py.code,
      `def system(x, n):\n    # ${comment(systemNames[system])}\n    return ${s.python}\n`,
      `n = np.arange(-12, 13, dtype=float)\nx = ${py.name}(n)\ny = system(${py.name}, n)\n\n` +
        'plt.stem(n, x, linefmt="C1-", markerfmt="C1o", label="input x[n]")\nplt.stem(n, y, label="output y[n]")\n' +
        'plt.xlabel("Index n")\nplt.legend()\nplt.show()\n',
    ].join('\n\n'),
    matlab: [
      matlabHeader(title),
      m.code,
      `system_output = @(x, n) ${s.matlab};\nn = -12:12;\nx = ${m.name}(n);\ny = system_output(${m.name}, n);\n\n` +
        "stem(n, x); hold on; stem(n, y, 'filled'); hold off;\nlegend('input x[n]', 'output y[n]');\nxlabel('Index n');\n",
    ].join('\n'),
    latex: inputTex(input.nodes, input.id, title) + '\n' + texAlign([{ row: `y[n] &= ${s.tex}` }]),
  };
}
