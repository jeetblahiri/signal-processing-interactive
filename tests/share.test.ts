import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  createSource,
  decodeShare,
  encodeShare,
  exportJSON,
  initialExperiment,
  isShareHash,
  labShare,
  MAX_SHARE_LENGTH,
  parseExperiment,
  shareUrl,
  shareWarning,
  updateParams,
  type Shared,
} from '../src/lib/workspace/index.ts';
import { buildExample, examples } from '../src/lib/workspace/examples.ts';
import { labLessons, validateLabSettings } from '../src/lib/curriculum/lab-settings.ts';
import { foundationDefaults } from '../src/lib/curriculum/foundations.ts';
import { initialRationalSettings } from '../src/lib/transforms/rational-experiment.ts';
import { lessons } from '../src/lib/curriculum/lessons.ts';

const raw = (value: unknown, prefix = '1z.') =>
  '#share=' + prefix + deflateRawSync(Buffer.from(JSON.stringify(value))).toString('base64url');

test('every example workspace survives a round trip through a link', async () => {
  for (const { id } of examples) {
    const experiment = buildExample(id);
    const hash = await encodeShare({ kind: 'studio', experiment });
    assert.ok(isShareHash(hash) && /^#share=1z\.[\w-]+$/.test(hash), id + ' is URL-safe');
    assert.ok(hash.length < 2500, id + ' stays short: ' + hash.length);
    const back = await decodeShare(hash);
    assert.equal(back.kind, 'studio');
    assert.deepEqual(back.experiment, parseExperiment(exportJSON(experiment)));
  }
});

test('names in any script survive the link', async () => {
  const base = initialExperiment();
  const experiment = {
    ...base,
    title: 'Señal ✓ संकेत 信号',
    nodes: base.nodes.map((n, i) => (i ? n : { ...n, name: 'δ-spike 😀 "quoted"' })),
  };
  const back = await decodeShare(await encodeShare({ kind: 'studio', experiment }));
  assert.equal(back.experiment?.title, experiment.title);
  assert.equal(back.experiment?.nodes[0].name, experiment.nodes[0].name);
});

test('lab settings round trip, and Studio signals travel only when a control uses one', async () => {
  const experiment = createSource(initialExperiment(), 'gaussian', 'dt');
  const id = experiment.selected!;
  const plain = labShare('equations', { domain: 'ct', order: 2, omega: 3, zeta: 0.25 }, experiment);
  assert.equal(plain.experiment, undefined);
  assert.deepEqual(await decodeShare(await encodeShare(plain)), plain);
  const linked = labShare('equations', { domain: 'dt', input: 'signal:' + id }, experiment);
  assert.ok(linked.experiment, 'the referenced workspace is included');
  const back = (await decodeShare(await encodeShare(linked))) as typeof linked;
  assert.deepEqual(back.settings, linked.settings);
  assert.ok(back.experiment!.nodes.some((n) => n.id === id));
  await assert.rejects(
    encodeShare({ kind: 'lab', lesson: 'equations', settings: { input: 'signal:' + id } }),
    /refers to a Studio signal/,
  );
  await assert.rejects(
    encodeShare({ ...linked, settings: { domain: 'ct', input: 'signal:' + id } }),
    /refers to a Studio signal/,
    'a discrete signal cannot drive a continuous-time lab',
  );
});

test('every lesson has a settings schema that rejects unknown and out-of-range values', () => {
  assert.deepEqual([...labLessons].sort(), lessons.map((l) => l.id).sort());
  for (const lesson of labLessons) {
    validateLabSettings(lesson, {});
    assert.throws(() => validateLabSettings(lesson, { nonsense: 1 }), /outside its range/);
    assert.throws(() => validateLabSettings(lesson, null), /no lab settings/);
  }
  for (const id of ['fundamentals', 'representations', 'complex', 'transformations', 'classification'])
    for (const d of ['ct', 'dt'] as const)
      validateLabSettings(id, { settings: foundationDefaults(id, d) });
  validateLabSettings('poles', { domain: 'dt', settings: initialRationalSettings('dt', true) });
  const bad: [string, object][] = [
    ['dft', { length: 1e9 }],
    ['equations', { tau: 0 }],
    ['equations', { tau: NaN }],
    ['equations', { __proto__: null, constructor: 1 }],
    ['dtft', { values: Array(129).fill(1) }],
    ['response', { length: 8 }],
    ['stft', { settings: { scenario: 'close' } }],
    ['transformations', { settings: { ...foundationDefaults('transformations'), extra: 1 } }],
    [
      'transformations',
      { settings: { ...foundationDefaults('transformations'), preset: 'resampling' } },
    ],
  ];
  for (const [lesson, settings] of bad)
    assert.throws(() => validateLabSettings(lesson, settings), /outside its range/, lesson);
  assert.throws(() => validateLabSettings('toString', {}), /does not exist/);
});

test('damaged, foreign and newer links fail with a clear message', async () => {
  const hash = await encodeShare({ kind: 'studio', experiment: initialExperiment() });
  for (const broken of [
    hash.slice(0, -20),
    hash.replace('1z.', '1j.'),
    '#share=',
    '#share=1z.',
    '#share=1z.%%%',
    '#share=nonsense',
    raw([1, 2]),
    raw({ v: 1, kind: 'other' }),
    raw({ v: 1, kind: 'studio' }),
  ])
    await assert.rejects(decodeShare(broken), /damaged/, broken.slice(0, 30));
  await assert.rejects(decodeShare(raw({ v: 2, kind: 'studio' })), /newer version/);
  await assert.rejects(decodeShare('#share=2z.abcd'), /newer version/);
  await assert.rejects(
    decodeShare(raw({ v: 1, kind: 'studio', experiment: { ...initialExperiment(), version: 9 } })),
    /version 1/,
  );
  await assert.rejects(decodeShare(raw({ v: 1, kind: 'lab', lesson: 'nope', settings: {} })), /exist/);
});

test('a small link cannot expand without bound', async () => {
  const bomb = '#share=1z.' + deflateRawSync(Buffer.alloc(8 * 1024 * 1024, 32)).toString('base64url');
  assert.ok(bomb.length < 4 * MAX_SHARE_LENGTH);
  await assert.rejects(decodeShare(bomb), /2 MiB/);
});

test('a workspace too large for a link asks for JSON instead', async () => {
  let experiment = createSource(initialExperiment(), 'sequence', 'dt');
  const values = Array.from({ length: 9000 }, (_, i) => Math.sin(i * i));
  experiment = updateParams(experiment, experiment.selected!, { start: 0, values });
  await assert.rejects(encodeShare({ kind: 'studio', experiment }), /Export it as JSON/);
});

test('browsers without compression streams write and read plain links', async () => {
  const saved = globalThis.CompressionStream;
  const shared: Shared = { kind: 'studio', experiment: initialExperiment() };
  try {
    // @ts-expect-error The property is removed to imitate an older browser.
    delete globalThis.CompressionStream;
    const hash = await encodeShare(shared);
    assert.ok(hash.startsWith('#share=1j.'));
    assert.deepEqual(await decodeShare(hash), shared);
  } finally {
    globalThis.CompressionStream = saved;
  }
});

test('links replace the page query and warn when only this computer can open them', () => {
  assert.equal(shareUrl('https://a.test/app/?v=2#old', '#share=1z.x'), 'https://a.test/app/#share=1z.x');
  assert.equal(shareWarning('https://a.test/app/'), null);
  assert.match(shareWarning('http://localhost:4173/')!, /only here/);
  assert.match(shareWarning('file:///Users/me/index.html')!, /only here/);
});
