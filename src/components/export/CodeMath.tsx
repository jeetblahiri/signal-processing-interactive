'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { languages, programFile, type Language, type Programs } from '../../lib/export/index';
import { copyText, download } from '../files';
import './code-math.css';

/** Long sample lists stay out of the page; Copy and Download always give the whole program. */
const MAX_LINES = 300;

/** The current signal or filter as runnable Python and MATLAB and as LaTeX equations. */
export default function CodeMath({ title, build }: { title: string; build: () => Programs }) {
  const [language, setLanguage] = useState<Language>('python'),
    [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  let programs: Programs | null = null,
    error = '';
  try {
    programs = build();
  } catch (e) {
    error = (e as Error).message;
  }
  const code = programs?.[language] ?? '';
  useEffect(() => setStatus('idle'), [code]);
  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  if (!programs)
    return (
      <p className="code-math-note" role="alert">
        {error}
      </p>
    );
  const info = languages.find((l) => l.id === language)!,
    lines = code.trimEnd().split('\n'),
    hidden = lines.length - MAX_LINES;
  return (
    <div className="code-math">
      <div className="code-math-bar">
        <div className="tab-pair code-math-tabs" role="group" aria-label="Export language">
          {languages.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={language === l.id}
              onClick={() => setLanguage(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="button mini"
          onClick={async () => setStatus((await copyText(code)) ? 'copied' : 'failed')}
        >
          {status === 'copied' ? <Check size={14} /> : <Copy size={14} />}
          {status === 'copied' ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          className="button mini"
          aria-label={'Download ' + info.label + ' file'}
          onClick={() => download(code, programFile(title, language), info.type)}
        >
          <Download size={14} />
          {info.file}
        </button>
      </div>
      <pre className="code-math-listing" tabIndex={0} aria-label={info.label + ' code'}>
        <code>{lines.slice(0, MAX_LINES).join('\n')}</code>
      </pre>
      {hidden > 0 && (
        <p className="code-math-note">
          {hidden.toLocaleString('en-US')} more lines are included when you copy or download.
        </p>
      )}
      <p className="code-math-note" role={status === 'failed' ? 'alert' : undefined}>
        {status === 'failed'
          ? 'This browser blocked copying. Download the file, or select the text above.'
          : language === 'python'
            ? 'Needs NumPy and Matplotlib, and SciPy for spectra and filters. It follows the same conventions as the plots here.'
            : language === 'matlab'
              ? 'Uses base MATLAB functions, so no toolbox is needed. It follows the same conventions as the plots here.'
              : 'Needs the amsmath package. One aligned equation per signal, inputs first.'}
      </p>
    </div>
  );
}
