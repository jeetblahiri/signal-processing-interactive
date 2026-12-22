'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { LabSettings } from '../../lib/curriculum/lab-settings';

/**
 * Lets a shared link set a lab's controls and lets the Share button read them. Labs keep
 * their own state: useLabSetting is useState with a starting value from the link and a
 * note of the current value for whoever asks.
 */
type Scope = { initial: LabSettings; current: RefObject<LabSettings> };
const LabContext = createContext<Scope | null>(null);

export function LabScope({
  initial,
  current,
  children,
}: {
  /** Settings from a link, already validated by decodeShare. */
  initial?: LabSettings;
  current: RefObject<LabSettings>;
  children: ReactNode;
}) {
  const scope = useMemo(() => ({ initial: { ...initial }, current }), [initial, current]);
  return <LabContext.Provider value={scope}>{children}</LabContext.Provider>;
}

export function useLabSetting<T>(
  key: string,
  fallback: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const scope = useContext(LabContext);
  const [value, setValue] = useState<T>(() =>
    scope && Object.hasOwn(scope.initial, key)
      ? (scope.initial[key] as T)
      : typeof fallback === 'function'
        ? (fallback as () => T)()
        : fallback,
  );
  const current = scope?.current;
  // A link sets a control once. A lab that remounts later, such as after a change of
  // domain, starts from its own defaults.
  useEffect(() => {
    if (scope) delete scope.initial[key];
  }, [scope, key]);
  useEffect(() => {
    if (!current) return;
    const settings = current.current;
    settings[key] = value;
    return () => {
      delete settings[key];
    };
  }, [current, key, value]);
  return [value, setValue];
}
