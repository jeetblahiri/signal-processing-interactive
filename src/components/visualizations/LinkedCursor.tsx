'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/**
 * A hover cursor shared by the plots inside one <CursorLink>. Each axis is named
 * ('time', 'frequency', 'tau', 'omega', …) so only plots that measure the same
 * quantity link: a time cursor never moves a frequency plot. Updates are coalesced
 * to one React render per animation frame.
 */
type Entry = { value: number; source: string } | null;
type Cursor = Record<string, Entry>;
type Link = { cursor: Cursor; set: (axis: string, value: number | null, source: string) => void };

const LinkContext = createContext<Link | null>(null);

export function CursorLink({ children }: { children: ReactNode }) {
  const [cursor, setCursor] = useState<Cursor>({});
  const pending = useRef<Cursor>({});
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const set = useCallback((axis: string, value: number | null, source: string) => {
    pending.current[axis] = value === null || !Number.isFinite(value) ? null : { value, source };
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const next = pending.current;
      pending.current = {};
      setCursor((old) => ({ ...old, ...next }));
    });
  }, []);
  const value = useMemo(() => ({ cursor, set }), [cursor, set]);
  return <LinkContext.Provider value={value}>{children}</LinkContext.Provider>;
}

export type LinkedAxis = {
  /** The shared value, from any plot on this axis (including this one). */
  value: number | null;
  /** True when the current value came from this plot. */
  own: boolean;
  set: (value: number | null) => void;
};

/** Read and write one axis of the surrounding cursor link. Null without a link or axis. */
export function useLinkedCursor(axis: string | undefined): LinkedAxis | null {
  const link = useContext(LinkContext);
  const source = useId();
  const entry = axis && link ? (link.cursor[axis] ?? null) : null;
  const setter = link?.set;
  // Stable across cursor updates, so plots can publish from effects without loops.
  const set = useCallback(
    (value: number | null) => {
      if (axis && setter) setter(axis, value, source);
    },
    [axis, setter, source],
  );
  return useMemo(
    () => (axis && link ? { value: entry?.value ?? null, own: entry?.source === source, set } : null),
    [axis, link, entry, source, set],
  );
}
