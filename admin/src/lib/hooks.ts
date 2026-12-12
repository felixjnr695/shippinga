import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from './format';

interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: string | undefined;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> & { reload: () => void; setData: (updater: T | ((prev: T | undefined) => T)) => void } {
  const [state, setState] = useState<AsyncState<T>>({ data: undefined, loading: true, error: undefined });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let alive = true;
    setState((prev) => ({ ...prev, loading: true, error: undefined }));
    fnRef.current()
      .then((data) => { if (alive) setState({ data, loading: false, error: undefined }); })
      .catch((err) => { if (alive) setState({ data: undefined, loading: false, error: errorMessage(err) }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setState((prev) => ({ ...prev, data: typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev.data) : updater }));
  }, []);

  return { ...state, reload, setData };
}
