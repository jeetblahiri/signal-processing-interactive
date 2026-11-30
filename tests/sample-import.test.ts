import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createHistory,
  createSource,
  historyReducer,
  initialExperiment,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { parseExperiment, exportCSV, exportJSON } from '../src/lib/workspace/persistence.ts';
import {
  parseSampleCSV,
  importSampleColumn,
  sampleColumnName,
  MAX_SAMPLE_ROWS,
} from '../src/lib/workspace/sample-import.ts';
import { evaluate } from '../src/lib/signal-engine/index.ts';

test('CSV import accepts signed single-column amplitudes, scientific notation, optional headers and selected start', () => {
  for (const text of ['  -.25\n+2e-1\n.5\n', 'Voltage\r\n-0.25\r\n.2\r\n.5\r\n']) {
    const csv = parseSampleCSV(text);
    assert.equal(csv.count, 3);
    assert.equal(csv.firstIndex, null);
    assert.deepEqual(csv.columns, [[-0.25, 0.2, 0.5]]);
    const base = initialExperiment(),
      exp = importSampleColumn(base, csv, 0, -4, 'My samples');
    assert.equal(exp.domain, 'dt');
    assert.equal(exp.instruments?.monitor, 'time');
    const n = exp.nodes.at(-1)!;
    assert.equal(n.name, 'My samples');
    assert.equal(exp.selected, n.id);
    assert.deepEqual(
      [-5, -4, -3, -2, -1].map((i) => evaluate(exp.nodes, n.id, i)),
      [0, -0.25, 0.2, 0.5, 0],
    );
    assert.ok(
      exp.view.xMin <= -4 && exp.view.xMax >= -2 && exp.view.yMin <= -0.25 && exp.view.yMax >= 0.5,
    );
    assert.deepEqual(exp.nodes.slice(0, -1), base.nodes);
    const history = historyReducer(createHistory(base), { type: 'commit', next: exp });
    assert.deepEqual(historyReducer(history, { type: 'undo' }).present, base);
    assert.deepEqual(parseExperiment(exportJSON(exp)), exp);
  }
});

test('Studio DT CSV, BOM, quoted comma and quote headers round-trip selected samples', () => {
  let exp = createSource(initialExperiment(), 'sequence', 'dt');
  const a = exp.selected!;
  exp = updateParams(exp, a, { start: -2, values: [-1, 2, 3, 1] });
  exp = createSource(exp, 'sequence', 'dt');
  const b = exp.selected!;
  exp = updateParams(exp, b, { start: -2, values: [0.75, -5, 8, 0] });
  exp = {
    ...exp,
    nodes: exp.nodes.map((n) => (n.id === b ? { ...n, name: 'Reading, "right"' } : n)),
    view: { ...exp.view, xMin: -2, xMax: 1 },
  };
  const table = parseSampleCSV('\ufeff' + exportCSV(exp));
  assert.equal(table.count, 4);
  assert.equal(table.firstIndex, -2);
  assert.match(table.labels[1], /Reading, "right"/);
  assert.equal(sampleColumnName(table, 1), 'Reading, "right"');
  const imported = importSampleColumn(exp, table, 1, 77, sampleColumnName(table, 1));
  for (let i = -3; i <= 2; i++)
    assert.equal(evaluate(imported.nodes, imported.selected!, i), evaluate(exp.nodes, b, i));
  const reordered = parseSampleCSV('Voltage,index,"Room ""A"""\n.8,4,-1\n1.2,5,.5');
  assert.deepEqual(reordered.columns, [
    [0.8, 1.2],
    [-1, 0.5],
  ]);
  assert.equal(reordered.firstIndex, 4);
  assert.deepEqual(parseSampleCSV('-1,3,5\n0,4,6').columns, [
    [3, 4],
    [5, 6],
  ]);
});

test('malformed, continuous-time, gapped, fractional and ambiguous CSV records are rejected', () => {
  for (const [input, reason] of [
    ['', 'at least one'],
    ['Amplitude\n', 'at least one'],
    ['n\n1', 'amplitude column'],
    ['n,Voltage\n1,2\n1,3', 'increase by one'],
    ['n,Voltage\n1,2\n3,3', 'increase by one'],
    ['n,Voltage\n3,2\n2,1', 'increase by one'],
    ['n,Voltage\n1.5,0', 'exact integers'],
    ['a,b\n1,2', 'explicit integer'],
    ['t (s),"x₁ Carrier"\n0,1', 'continuous time'],
    ['n,index,a\n1,1,3', 'one integer'],
    ['n,a\n1,NaN', 'finite decimal'],
    ['n,a\n1,1e309', 'finite decimal'],
    ['n,a\n1,', 'Missing value'],
    ['n,a\n1,2,3', 'fields'],
    ['a\n1\n\n3', 'blank record'],
    ['a\n1\n""', 'Missing value'],
    ['n,"a\n1,2', 'inside a quoted field'],
    ['"a"oops\n3', 'closing quote'],
    ['n,a\n1,3"b', 'quoted field'],
    ['n,\n1,2', 'column needs a name'],
  ])
    assert.throws(() => parseSampleCSV(input), new RegExp(reason, 'i'), input);
  const table = parseSampleCSV('Amplitude\n1');
  assert.throws(() => importSampleColumn(initialExperiment(), table, 0, 0.1, 'Signal'), /exact integer/);
  assert.throws(
    () => importSampleColumn(initialExperiment(), table, 3, 0, 'Signal'),
    /amplitude column/,
  );
  assert.throws(() => importSampleColumn(initialExperiment(), table, 0, 0, ' '), /signal name/);
});

test('exported CT observations are distinguished from implicit sample indices', () => {
  const text = exportCSV(initialExperiment(), 17);
  assert.throws(() => parseSampleCSV(text), /continuous time/i);
});

test('numeric range errors preserve the draft, allow another channel, and handle axis boundary values', () => {
  const table = parseSampleCSV('n,large,valid\n-1,1e15,1e12\n0,-1e15,-1e12');
  const base = initialExperiment();
  assert.throws(() => importSampleColumn(base, table, 0, 0, 'Too large'), /rescale/i);
  const bounded = importSampleColumn(base, table, 1, 0, 'Bounded');
  assert.equal(bounded.view.yMin, -1e12);
  assert.equal(bounded.view.yMax, 1e12);
  const lone = parseSampleCSV('0');
  for (const start of [-1e12, 1e12]) {
    const exp = importSampleColumn(base, lone, 0, start, 'Boundary');
    assert.ok(exp.view.xMax > exp.view.xMin && exp.view.xMax >= start && exp.view.xMin <= start);
  }
  assert.throws(() => importSampleColumn(base, lone, 0, 1e12 + 1, 'Index'), /axis limit/i);
  assert.deepEqual(base, initialExperiment());
});

test('a full 16,384-row sequence fits the DT observation window and a larger record is rejected', () => {
  const raw = Array.from({ length: MAX_SAMPLE_ROWS }, (_, i) => String(i % 3)).join('\n');
  const table = parseSampleCSV(raw),
    exp = importSampleColumn(initialExperiment(), table, 0, 12, 'Full record');
  assert.equal(table.count, 16384);
  assert.equal(exp.view.xMax - exp.view.xMin, 16383);
  assert.equal(evaluate(exp.nodes, exp.selected!, 12 + 16383), 16383 % 3);
  assert.throws(() => parseSampleCSV(raw + '\n1'), /16,384/);
});
