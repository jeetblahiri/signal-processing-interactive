import { validateInstruments } from './instruments.ts';
import { validateChallenge } from './challenge.ts';
import { sample, validateGraph } from '../signal-engine/index.ts';
import type { Experiment, SignalNode, Viewport } from '../signal-engine/types.ts';

// Links extend the same validated format, so they are part of the persistence interface.
export * from './share.ts';

export type WorkspaceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export type SavedExperiment = { id: string; title: string; updatedAt: string; error?: string };
const autosaveKey = 'signal-studio:v1:draft';
const libraryPrefix = 'signal-studio:v1:experiment/';
export const MAX_EXPERIMENT_BYTES = 2 * 1024 * 1024;
// UTF-8 uses at most three bytes per UTF-16 code unit.
function fitsFile(text: string, limit = MAX_EXPERIMENT_BYTES) {
  return (
    text.length <= limit && (text.length * 3 <= limit || new TextEncoder().encode(text).length <= limit)
  );
}
const canReadAsObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readableString(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    !!value.trim() &&
    value.length <= max &&
    !/[\uD800-\uDFFF]/u.test(value) &&
    !Array.from(value).some((char) => char.charCodeAt(0) < 32)
  );
}

export function validateViewport(view: Viewport, domain: Experiment['domain']): void {
  if (view.samples !== undefined && ![513, 1025, 2049, 4097].includes(view.samples))
    throw new Error('Choose a supported continuous rendering resolution.');
  for (const key of ['xMin', 'xMax', 'yMin', 'yMax'] as const) {
    if (!Number.isFinite(view[key]) || Math.abs(view[key]) > 1e12)
      throw new Error('Axis bounds must be finite and within ±10¹².');
  }
  if (view.xMin >= view.xMax || view.yMin >= view.yMax)
    throw new Error('Each axis maximum must exceed its minimum.');
  if (domain === 'dt' && Math.floor(view.xMax) - Math.ceil(view.xMin) + 1 > 16384)
    throw new Error('Use a discrete observation window containing at most 16,384 samples.');
}

export function validateExperiment(exp: Experiment): void {
  if (!canReadAsObject(exp) || exp.version !== 1)
    throw new Error('Expected a Signal Studio version 1 experiment.');
  if (!readableString(exp.title, 160))
    throw new Error('Give the experiment a title of 1–160 characters.');
  if (exp.domain !== 'ct' && exp.domain !== 'dt') throw new Error('Unknown experiment time domain.');
  if (!canReadAsObject(exp.view)) throw new Error('The experiment has no valid viewport.');
  validateViewport(exp.view, exp.domain);
  validateInstruments(exp.instruments);
  if (!Array.isArray(exp.nodes) || exp.nodes.length > 128)
    throw new Error('A workspace can contain at most 128 signal nodes.');
  const ids = new Set<string>();
  const symbols = new Set<string>();
  for (const node of exp.nodes) {
    if (
      !canReadAsObject(node) ||
      !readableString(node.id, 96) ||
      !readableString(node.name, 160) ||
      !readableString(node.symbol, 48) ||
      typeof node.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(node.color) ||
      typeof node.visible !== 'boolean' ||
      !canReadAsObject(node.expression)
    )
      throw new Error('A signal has invalid metadata.');
    if (ids.has(node.id) || symbols.has(node.symbol))
      throw new Error('Each signal needs a unique identifier and symbol.');
    const e = node.expression;
    if (
      (e.kind === 'unary' && !ids.has(e.input)) ||
      (e.kind === 'binary' && (!ids.has(e.left) || !ids.has(e.right)))
    )
      throw new Error('An operation must follow both of its input signals.');
    ids.add(node.id);
    symbols.add(node.symbol);
  }
  validateGraph(exp.nodes);
  validateChallenge(exp);
  if (
    exp.selected !== null &&
    !exp.nodes.some((node) => node.id === exp.selected && node.domain === exp.domain)
  )
    throw new Error('The selected signal is missing from the current domain.');
}

export function parseExperiment(text: string): Experiment {
  if (typeof text !== 'string' || !fitsFile(text))
    throw new Error('Experiment files must be smaller than 2 MiB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The experiment file contains invalid JSON.');
  }
  const exp = parsed as Experiment;
  validateExperiment(exp);
  return {
    version: 1,
    ...(exp.instruments === undefined ? {} : { instruments: exp.instruments }),
    title: exp.title,
    nodes: exp.nodes,
    domain: exp.domain,
    view: exp.view,
    selected: exp.selected,
  };
}

function serialize(exp: Experiment, pretty = false): string {
  validateExperiment(exp);
  if (pretty) {
    const formatted = JSON.stringify(exp, null, 2);
    if (fitsFile(formatted)) return formatted;
  }
  const compact = JSON.stringify(exp);
  if (!fitsFile(compact)) throw new Error('This experiment exceeds the 2 MiB file limit.');
  return compact;
}

export function exportJSON(exp: Experiment): string {
  return serialize(exp, true);
}

// Keep user-supplied labels as literal text when opened in spreadsheet software.
function csvLabel(value: string) {
  const safe = /^[\s]*[=+@-]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function exportCSV(exp: Experiment, count = exp.view.samples ?? 1025): string {
  validateExperiment(exp);
  const nodes = exp.nodes.filter((n) => n.domain === exp.domain);
  if (!nodes.length) throw new Error('Add a signal in this domain before exporting samples.');
  const { xMin, xMax } = exp.view;
  const series = nodes.map((node: SignalNode) => sample(exp.nodes, node.id, xMin, xMax, count));
  const rows = [
    [
      exp.domain === 'ct' ? 't (s)' : 'n',
      ...nodes.map((node) => csvLabel(node.symbol + ' ' + node.name)),
    ].join(','),
  ];
  for (let i = 0; i < series[0].length; i++) {
    const values = series.map((points) => (Number.isFinite(points[i].y) ? String(points[i].y) : ''));
    rows.push([series[0][i].x, ...values].join(','));
  }
  return rows.join('\r\n') + '\r\n';
}

export function autosave(exp: Experiment, storage: WorkspaceStorage = globalThis.localStorage): void {
  const text = serialize(exp);
  try {
    storage.setItem(autosaveKey, text);
  } catch {
    throw new Error('Could not save the draft to browser storage. Export JSON to keep a copy.');
  }
}

export function restoreAutosave(storage: WorkspaceStorage = globalThis.localStorage): Experiment | null {
  const value = storage.getItem(autosaveKey);
  return value === null ? null : parseExperiment(value);
}

function recordId(title: string) {
  return encodeURIComponent(title.trim().normalize('NFC'));
}

function parseRecord(value: string, id: string): { updatedAt: string; experiment: Experiment } {
  if (!fitsFile(value, MAX_EXPERIMENT_BYTES + 256))
    throw new Error('The saved experiment exceeds the file size limit.');
  let record: unknown;
  try {
    record = JSON.parse(value);
  } catch {
    throw new Error('A saved experiment has invalid JSON.');
  }
  if (
    !canReadAsObject(record) ||
    typeof record.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(record.updatedAt))
  )
    throw new Error('A saved experiment has invalid metadata.');
  const experiment = record.experiment as Experiment;
  validateExperiment(experiment);
  if (recordId(experiment.title) !== id)
    throw new Error('The saved experiment has an inconsistent name.');
  return { updatedAt: record.updatedAt, experiment };
}

export function saveExperiment(
  exp: Experiment,
  storage: WorkspaceStorage = globalThis.localStorage,
): string {
  const experiment = serialize(exp);
  const id = recordId(exp.title);
  const record =
    '{"updatedAt":' + JSON.stringify(new Date().toISOString()) + ',"experiment":' + experiment + '}';
  try {
    storage.setItem(libraryPrefix + id, record);
  } catch {
    throw new Error('Could not save this experiment to browser storage. Export JSON to keep a copy.');
  }
  return id;
}

export function listExperiments(storage: WorkspaceStorage = globalThis.localStorage): SavedExperiment[] {
  const records: SavedExperiment[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(libraryPrefix)) continue;
    const raw = storage.getItem(key);
    if (raw === null) continue;
    const id = key.slice(libraryPrefix.length);
    try {
      const { updatedAt, experiment } = parseRecord(raw, id);
      records.push({ id, title: experiment.title, updatedAt });
    } catch (error) {
      // One damaged record should leave unrelated saves available for recovery.
      let title = id;
      try {
        title = decodeURIComponent(id);
      } catch {
        /* Keep the storage key as a fallback name. */
      }
      records.push({
        id,
        title,
        updatedAt: '',
        error: error instanceof Error ? error.message : 'Unreadable saved experiment.',
      });
    }
  }
  return records.sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title),
  );
}

export function loadExperiment(
  id: string,
  storage: WorkspaceStorage = globalThis.localStorage,
): Experiment {
  const value = storage.getItem(libraryPrefix + id);
  if (value === null) throw new Error('This saved experiment could not be found.');
  return parseRecord(value, id).experiment;
}

export function deleteExperiment(id: string, storage: WorkspaceStorage = globalThis.localStorage): void {
  storage.removeItem(libraryPrefix + id);
}
