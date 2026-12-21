'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Which tagged equation symbol the reader is pointing at. Hover or focus shows it while
 * the pointer stays; a click pins it, so the reader can scroll to the plot and keep the
 * highlight. Plots read it with useFocusedSymbol.
 */
type Focus = {
  active: string | null;
  pinned: string | null;
  hover: (tag: string | null) => void;
  toggle: (tag: string) => void;
};
const FocusContext = createContext<Focus | null>(null);

export function SymbolFocus({ children }: { children: ReactNode }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const hover = useCallback((tag: string | null) => setHovered(tag), []);
  const toggle = useCallback((tag: string) => setPinned((p) => (p === tag ? null : tag)), []);
  const value = useMemo(
    () => ({ active: hovered ?? pinned, pinned, hover, toggle }),
    [hovered, pinned, hover, toggle],
  );
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

export const useSymbolFocus = () => useContext(FocusContext);

/** The highlighted symbol when it is one of `tags`, otherwise null. */
export function useFocusedSymbol(tags: readonly string[] | undefined): string | null {
  const active = useContext(FocusContext)?.active ?? null;
  return active && tags?.includes(active) ? active : null;
}
