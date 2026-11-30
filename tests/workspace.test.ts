import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Experiment } from '../src/lib/signal-engine/types.ts';
import { evaluate } from '../src/lib/signal-engine/index.ts';
import {
  initialExperiment,
  createSource,
  applyUnary,
  applyBinary,
  updateParams,
  removeSignal,
  selectSignal,
  toggleVisible,
  setDomain,
  historyReducer,
  createHistory,
  exportJSON,
  parseExperiment,
  exportCSV,
  validateExperiment,
  listExperiments,
  loadExperiment,
  saveExperiment,
  deleteExperiment,
  autosave,
  restoreAutosave,
} from '../src/lib/workspace/index.ts';

class MemoryStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

function selectedValue(exp: Experiment, x: number) {
  return evaluate(exp.nodes, exp.selected!, x);
}
function adjust(json: string, change: (obj: Experiment) => void) {
  const object = JSON.parse(json) as Experiment;
  change(object);
  return JSON.stringify(object);
}

test('starter graph provides two distinct overlaid signals and amplitude controls propagate through descendants', () => {
  const base = initialExperiment();
  const [sine, cosine] = base.nodes;
  assert.equal(base.selected, sine.id);
  assert.equal(sine.visible && cosine.visible, true);
  const combined = applyBinary(base, 'add', cosine.id);
  const shifted = applyUnary(combined, 'shift', 0.25);
  const reversed = applyUnary(shifted, 'reverse', 1);
  const adjusted = updateParams(reversed, sine.id, { amplitude: 2, frequency: 1.5 });
  for (const x of [-1.2, -0.5, 0, 0.1, 0.9]) {
    const t = -x - 0.25;
    assert.ok(
      Math.abs(
        selectedValue(adjusted, x) - (2 * Math.sin(3 * Math.PI * t) + 0.65 * Math.cos(Math.PI * t)),
      ) < 1e-12,
    );
  }
  assert.equal(adjusted.nodes.length, 5);
  assert.equal(evaluate(reversed.nodes, sine.id, 0.25), 1);
  assert.equal(selectSignal(adjusted, shifted.selected!).nodes, adjusted.nodes);
});

test('undo and redo preserve earlier graphs; a new edit discards the redo branch', () => {
  const start = initialExperiment();
  const changed = updateParams(start, start.selected!, { frequency: 2 });
  let h = historyReducer(createHistory(start), { type: 'commit', next: changed, group: 'frequency' });
  const changedAgain = updateParams(changed, start.selected!, { frequency: 3 });
  h = historyReducer(h, { type: 'commit', next: changedAgain, group: 'frequency' });
  assert.equal(h.past.length, 1);
  h = historyReducer(h, { type: 'finish' });
  h = historyReducer(h, { type: 'undo' });
  assert.deepEqual(h.present, start);
  h = historyReducer(h, { type: 'redo' });
  assert.deepEqual(h.present, changedAgain);
  h = historyReducer(h, { type: 'undo' });
  h = historyReducer(h, { type: 'commit', next: createSource(start, 'step', 'ct') });
  assert.equal(h.future.length, 0);
  assert.equal(historyReducer(h, { type: 'redo' }), h);
  const group = historyReducer(h, { type: 'reset', next: start });
  assert.equal(group.past.length, 0);
});

test('changing domains selects the correct signal, sequences get integer axes, and nodes cannot lose inputs', () => {
  const start = initialExperiment();
  const dt = createSource(start, 'sequence', 'ct');
  assert.equal(dt.domain, 'dt');
  assert.equal(dt.view.xMin, -12);
  assert.throws(() => applyBinary(dt, 'add', start.selected!), /domain/i);
  const transformed = applyUnary(dt, 'shift', 1);
  assert.throws(() => removeSignal(transformed, dt.selected!), /before/i);
  const removed = removeSignal(transformed, transformed.selected!);
  assert.equal(removed.selected, dt.selected);
  const hidden = toggleVisible(removed, dt.selected!);
  assert.equal(hidden.nodes.at(-1)!.visible, false);
  const ct = setDomain(hidden, 'ct');
  assert.equal(ct.selected, start.selected);
  assert.equal(setDomain(start, 'dt').selected, null);
});

test('saved graphs round-trip and named storage updates a single title without modifying the draft', () => {
  const storage = new MemoryStorage();
  assert.equal(restoreAutosave(storage), null);
  const initial = initialExperiment();
  const graph = applyBinary(initial, 'add', initial.nodes[1].id);
  const changed = updateParams(graph, initial.selected!, { phase: 45 });
  assert.deepEqual(parseExperiment(exportJSON(changed)), changed);
  autosave(initial, storage);
  const name = saveExperiment(graph, storage);
  assert.equal(saveExperiment(changed, storage), name);
  const otherName = saveExperiment({ ...changed, title: '夜 / study' }, storage);
  assert.equal(listExperiments(storage).length, 2);
  assert.deepEqual(loadExperiment(name, storage), changed);
  assert.deepEqual(restoreAutosave(storage), initial);
  deleteExperiment(otherName, storage);
  assert.throws(() => loadExperiment(otherName, storage), /found/i);
  assert.equal(listExperiments(storage).length, 1);
});

test('import rejects broken JSON, illegal axes, metadata, topologies, generator parameters, and cross-domain edges', () => {
  const initial = initialExperiment();
  const source = exportJSON(applyBinary(initial, 'multiply', initial.nodes[1].id));
  const corruptions: Array<(exp: Experiment) => void> = [
    (exp) => {
      exp.nodes = [...exp.nodes, exp.nodes[0]];
    },
    (exp) => {
      exp.nodes[0].symbol = exp.nodes[1].symbol;
    },
    (exp) => {
      exp.nodes[0].color = 'x)';
    },
    (exp) => {
      exp.nodes.reverse();
    },
    (exp) => {
      exp.nodes[0].expression = { kind: 'unary', op: 'even', input: exp.nodes[0].id, value: 0 };
    },
    (exp) => {
      exp.nodes[2].expression = { kind: 'binary', op: 'add', left: 'missing', right: 'missing' };
    },
    (exp) => {
      exp.nodes[1].domain = 'dt';
    },
    (exp) => {
      exp.nodes[1].expression = {
        kind: 'source',
        generator: 'triangle',
        params: { amplitude: 1, center: 0, width: 0 },
      };
    },
    (exp) => {
      exp.view.xMax = exp.view.xMin;
    },
    (exp) => {
      exp.selected = 'missing';
    },
  ];
  for (const mutate of corruptions) assert.throws(() => parseExperiment(adjust(source, mutate)));
  assert.throws(() => parseExperiment('{"'), /JSON/i);
  assert.throws(() => parseExperiment('null'));
  assert.throws(() => validateExperiment({ ...initial, title: ' ' }));
  const store = new MemoryStorage();
  autosave(initial, store);
  store.setItem(store.key(0)!, '{bad');
  assert.throws(() => restoreAutosave(store), /JSON/i);
});

test('CSV contains aligned current-domain samples and quotes custom labels', () => {
  const initial = initialExperiment();
  initial.nodes[0].name = 'A, "tone"';
  const rows = exportCSV(initial, 7).trim().split('\r\n');
  assert.equal(rows.length, 8);
  assert.equal(rows[0], 't (s),"x₁ A, ""tone""","x₂ Reference"');
  const [zero, s, c] = rows[4].split(',').map(Number);
  assert.equal(zero, 0);
  assert.equal(s, 0);
  assert.equal(c, 0.65);
  const dt = createSource(initial, 'sequence', 'dt');
  const discreteRows = exportCSV({ ...dt, view: { ...dt.view, xMin: -1.2, xMax: 1.4 } }, 7)
    .trim()
    .split('\r\n');
  assert.equal(discreteRows.length, 4);
  assert.match(discreteRows[0], /^n,/);
  assert.deepEqual(
    discreteRows.slice(1).map((row) => Number(row.split(',')[0])),
    [-1, 0, 1],
  );
});

test('corrupt named save does not prevent opening an independent experiment', () => {
  const storage = new MemoryStorage();
  const exp = initialExperiment();
  const first = saveExperiment(exp, storage);
  const second = saveExperiment({ ...exp, title: 'Second experiment' }, storage);
  const key = [...storage.data.keys()].find((k) => k.endsWith(first))!;
  storage.setItem(key, 'damaged');
  const listing = listExperiments(storage);
  assert.ok(listing.find((row) => row.id === first)?.error);
  assert.equal(loadExperiment(second, storage).title, 'Second experiment');
  assert.throws(() => loadExperiment(first, storage));
});

test('persistence preserves a chosen CT rendering resolution and rejects oversized or unusable imports', () => {
  const exp = initialExperiment();
  const resolution = { ...exp, view: { ...exp.view, samples: 513 } };
  assert.deepEqual(parseExperiment(exportJSON(resolution)), resolution);
  assert.equal(exportCSV(resolution).trim().split('\r\n').length, 514);
  assert.throws(() => validateExperiment({ ...exp, view: { ...exp.view, samples: 1 } }));
  assert.throws(() => parseExperiment(' '.repeat(2 * 1024 * 1024 + 1)), /MiB/i);
  let chain = exp;
  // A small stored graph can encode exponentially many evaluation branches.
  assert.throws(() => {
    for (let i = 0; i < 30; i++) chain = applyUnary(chain, 'even', 0);
  }, /limit|levels/i);
  const store = new MemoryStorage();
  store.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  assert.throws(() => saveExperiment(exp, store), /export json/i);
  assert.throws(() => autosave(exp, store), /export json/i);
});
