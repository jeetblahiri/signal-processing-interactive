import type { Experiment } from '../signal-engine/types.ts';
import { referencedSignals, validateLabSettings, type LabSettings } from '../curriculum/lab-settings.ts';
import { MAX_EXPERIMENT_BYTES, parseExperiment } from './persistence.ts';

/**
 * A workspace packed into a link. The payload is JSON, compressed with raw DEFLATE and
 * written as base64url after "#share=". Browsers never send the part after # to a server,
 * so nothing is uploaded: the link itself is the storage.
 */
export type SharedStudio = { kind: 'studio'; experiment: Experiment };
export type SharedLab = {
  kind: 'lab';
  lesson: string;
  settings: LabSettings;
  /** Present when the lab uses a signal from the Studio. */
  experiment?: Experiment;
};
export type Shared = SharedStudio | SharedLab;

const PREFIX = '#share=';
/** Version and encoding: z is DEFLATE, j is plain JSON for browsers without CompressionStream. */
const DEFLATED = '1z.',
  PLAIN = '1j.';
/** Longer links are cut off by some chat and mail programs. */
export const MAX_SHARE_LENGTH = 32_000;
const damaged = () => new Error('This shared link is incomplete or damaged. Ask for a new copy.');

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[\w-]+$/.test(text)) throw damaged();
  try {
    const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    throw damaged();
  }
}

/** Run bytes through a (de)compression stream, stopping once the output exceeds the limit. */
async function pump(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // A read error reports the same failure, so the write side needs no second report.
  const written = writer.write(bytes).then(() => writer.close());
  written.catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new Error('This shared link expands beyond the 2 MiB experiment limit.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Check and rebuild a payload, dropping anything the format does not define. */
function readShared(value: unknown): Shared {
  const v = value as { v?: unknown; kind?: unknown } & Record<string, unknown>;
  if (typeof v !== 'object' || v === null) throw damaged();
  if (typeof v.v !== 'number') throw damaged();
  if (v.v !== 1) throw new Error('This link was made with a newer version of Phaseform.');
  const experiment =
    v.experiment === undefined ? undefined : parseExperiment(JSON.stringify(v.experiment));
  if (v.kind === 'studio' && experiment) return { kind: 'studio', experiment };
  if (v.kind !== 'lab' || typeof v.lesson !== 'string') throw damaged();
  validateLabSettings(v.lesson, v.settings, experiment);
  return {
    kind: 'lab',
    lesson: v.lesson,
    settings: v.settings,
    ...(experiment ? { experiment } : {}),
  };
}

/** The URL fragment, including its leading #, that reopens this configuration. */
export async function encodeShare(shared: Shared): Promise<string> {
  const checked = readShared({ v: 1, ...shared });
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...checked }));
  const body =
    typeof CompressionStream === 'undefined'
      ? PLAIN + toBase64Url(bytes)
      : DEFLATED +
        toBase64Url(await pump(bytes, new CompressionStream('deflate-raw'), MAX_EXPERIMENT_BYTES));
  const hash = PREFIX + body;
  if (hash.length > MAX_SHARE_LENGTH)
    throw new Error(
      'This workspace is too large for a link, usually because of a long sample sequence. Export it as JSON instead.',
    );
  return hash;
}

export const isShareHash = (hash: string) => hash.startsWith(PREFIX);

export async function decodeShare(hash: string): Promise<Shared> {
  if (!isShareHash(hash)) throw damaged();
  const body = hash.slice(PREFIX.length);
  // Links passed on by other programs may gain characters, but never this many.
  if (body.length > 4 * MAX_SHARE_LENGTH) throw damaged();
  const kind = body.slice(0, 3),
    data = body.slice(3);
  let bytes: Uint8Array;
  if (kind === PLAIN) bytes = fromBase64Url(data);
  else if (kind === DEFLATED) {
    if (typeof DecompressionStream === 'undefined')
      throw new Error('This browser is too old to open a compressed link. Update it and try again.');
    const packed = fromBase64Url(data);
    try {
      bytes = await pump(packed, new DecompressionStream('deflate-raw'), MAX_EXPERIMENT_BYTES);
    } catch (e) {
      throw e instanceof Error && e.message.includes('2 MiB') ? e : damaged();
    }
  } else if (/^\d+[a-z]\./.test(body))
    throw new Error('This link was made with a newer version of Phaseform.');
  else throw damaged();
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw damaged();
  }
  return readShared(value);
}

/** A lab payload, carrying the Studio signals only when a control refers to one. */
export function labShare(lesson: string, settings: LabSettings, experiment: Experiment): SharedLab {
  return {
    kind: 'lab',
    lesson,
    settings,
    ...(referencedSignals(settings).length ? { experiment } : {}),
  };
}

/** The complete link for a page address, replacing any query or fragment it had. */
export function shareUrl(page: string, hash: string): string {
  return page.replace(/[?#].*$/s, '') + hash;
}

/** Why a link made on this page would not open for somebody else, if it would not. */
export function shareWarning(page: string): string | null {
  const url = new URL(page);
  if (url.protocol === 'file:')
    return 'This copy of Phaseform is a file on your computer, so the link opens only here. Make the link on the published site to share it.';
  if (/^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/.test(url.hostname))
    return 'This copy of Phaseform runs on your computer, so the link opens only here. Make the link on the published site to share it.';
  return null;
}
