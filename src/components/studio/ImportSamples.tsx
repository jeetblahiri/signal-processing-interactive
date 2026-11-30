import { useMemo, useRef, useState } from 'react';
import { FileUp, Plus } from 'lucide-react';
import type { Experiment } from '../../lib/signal-engine/types';
import {
  importSampleColumn,
  MAX_SAMPLE_FILE_BYTES,
  parseSampleCSV,
  sampleColumnName,
} from '../../lib/workspace/sample-import';
import { Modal } from './Modal';
import './import-samples.css';

type Props = { exp: Experiment; close: () => void; load: (next: Experiment) => void };
const describe = (e: unknown) => (e instanceof Error ? e.message : 'Could not import these samples.');

export default function ImportSamples({ exp, close, load }: Props) {
  const [raw, setRaw] = useState(''),
    [column, setColumn] = useState(0),
    [start, setStart] = useState('0');
  const [name, setName] = useState<string | null>(null),
    [message, setMessage] = useState(''),
    [filename, setFilename] = useState('');
  const [reading, setReading] = useState(false),
    revision = useRef(0),
    fileInput = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => {
    if (!raw.trim()) return {};
    try {
      return { table: parseSampleCSV(raw) };
    } catch (e) {
      return { error: describe(e) };
    }
  }, [raw]);
  const table = parsed.table;
  const chosenName = name ?? (table ? sampleColumnName(table, column) : '');
  const first = table?.firstIndex ?? (start.trim() ? Number(start) : NaN);
  const prepared = useMemo(() => {
    if (!table) return {};
    try {
      return { next: importSampleColumn(exp, table, column, first, chosenName) };
    } catch (e) {
      return { error: describe(e) };
    }
  }, [table, column, first, exp, chosenName]);
  function resetDraft(text: string, file = '') {
    setRaw(text);
    setColumn(0);
    setName(null);
    setFilename(file);
    setMessage('');
  }
  async function readFile(file?: File) {
    if (!file) return;
    const version = ++revision.current;
    setReading(true);
    setMessage('');
    try {
      if (file.size > MAX_SAMPLE_FILE_BYTES) throw new Error('Choose a file smaller than 64 MiB.');
      const text = await file.text();
      if (version === revision.current) resetDraft(text, file.name);
    } catch (error) {
      if (version === revision.current) {
        resetDraft('');
        setMessage(describe(error));
      }
    } finally {
      if (version === revision.current) setReading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }
  const error = message || parsed.error || prepared.error;
  const values = table?.columns[column];
  function add() {
    if (!prepared.next || reading) return;
    try {
      load(prepared.next);
      close();
    } catch (e) {
      setMessage(describe(e));
    }
  }
  return (
    <Modal title="Import samples" onClose={close} wide>
      <div className="sample-import">
        <p>
          Import a discrete sequence from a CSV file or paste its values. Multiple amplitude columns need
          an integer <code>n</code> or <code>index</code> column.
        </p>
        <div className="si-file">
          <button type="button" className="button" onClick={() => fileInput.current?.click()}>
            <FileUp size={16} />
            Choose CSV file
          </button>
          <input
            type="file"
            accept=".csv,text/csv"
            ref={fileInput}
            aria-label="CSV file"
            tabIndex={-1}
            className="visually-hidden"
            onChange={(e) => void readFile(e.currentTarget.files?.[0])}
          />
          <span aria-live="polite">{reading ? 'Reading file…' : filename}</span>
        </div>
        <label>
          CSV data
          <textarea
            rows={5}
            value={raw}
            placeholder={'n,Amplitude\n-1,0.5\n0,1\n1,0.5'}
            spellCheck={false}
            onChange={(e) => {
              revision.current++;
              setReading(false);
              resetDraft(e.target.value);
            }}
          />
        </label>
        {table && (
          <>
            <div className="si-fields">
              <label>
                Amplitude column
                <select
                  value={column}
                  onChange={(e) => {
                    setColumn(Number(e.target.value));
                    setName(null);
                    setMessage('');
                  }}
                >
                  {table.labels.map((label, i) => (
                    <option key={i} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {table.firstIndex === null && (
                <label>
                  Start index
                  <input
                    type="number"
                    step="1"
                    value={start}
                    onChange={(e) => {
                      setStart(e.target.value);
                      setMessage('');
                    }}
                  />
                </label>
              )}
              <label>
                Signal name
                <input
                  maxLength={80}
                  value={chosenName}
                  onChange={(e) => {
                    setName(e.target.value);
                    setMessage('');
                  }}
                />
              </label>
            </div>
            {values && Number.isSafeInteger(first) && (
              <section aria-label="Sample preview" className="si-preview">
                <h3>Sample preview</h3>
                <p>
                  {table.count.toLocaleString('en-US')} {table.count === 1 ? 'sample' : 'samples'} ·
                  Indices {first} to {first + table.count - 1}
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Index n</th>
                      <th>Amplitude</th>
                    </tr>
                  </thead>
                  <tbody>
                    {values.slice(0, 5).map((v, i) => (
                      <tr key={i}>
                        <td>{first + i}</td>
                        <td>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {table.count > 5 && <small>Showing the first five samples.</small>}
              </section>
            )}
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="button" type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="button" disabled={!prepared.next || reading} onClick={add}>
            <Plus size={16} />
            Add sequence
          </button>
        </div>
      </div>
    </Modal>
  );
}
