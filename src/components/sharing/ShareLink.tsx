'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import { encodeShare, shareUrl, shareWarning, type Shared } from '../../lib/workspace/share';
import { copyText } from '../files';
import './sharing.css';

/** A link that carries the given workspace or lab, with a copy button. */
export default function ShareLink({ shared, label }: { shared: Shared; label: string }) {
  const [link, setLink] = useState(''),
    [error, setError] = useState(''),
    [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let current = true;
    setLink('');
    setError('');
    setStatus('idle');
    encodeShare(shared).then(
      (hash) => current && setLink(shareUrl(window.location.href, hash)),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [shared]);
  if (error)
    return (
      <p className="share-error" role="alert">
        {error}
      </p>
    );
  const warning = shareWarning(window.location.href);
  return (
    <div className="share-link">
      <label className="visually-hidden" htmlFor="share-link-field">
        {label}
      </label>
      <div className="share-row">
        <Link2 size={16} aria-hidden="true" />
        <input
          id="share-link-field"
          ref={field}
          readOnly
          value={link}
          placeholder="Preparing the link…"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          className="primary"
          disabled={!link}
          onClick={async () => setStatus((await copyText(link, field.current)) ? 'copied' : 'failed')}
        >
          {status === 'copied' ? <Check size={15} /> : <Copy size={15} />}
          {status === 'copied' ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {status === 'failed' && (
        <p className="share-error" role="alert">
          This browser blocked copying. The link is selected, so press Ctrl or ⌘ + C.
        </p>
      )}
      {warning && <p className="share-warning">{warning}</p>}
      <p className="muted">
        The link itself holds the {shared.kind === 'lab' ? 'lab settings' : 'workspace'}. Nothing is
        uploaded, and later changes here do not alter it.
      </p>
    </div>
  );
}
