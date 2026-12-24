import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppRoute } from '../types';

type Values = Map<string, unknown>;
const ViewContext = createContext<Values | null>(null);

/** 瀏覽器歷程只記錄編號。篩選和位置由登入後的元件保管，登出時一起清除。 */
export function ViewHistory({ page, children }: { page: AppRoute; children: ReactNode }) {
  const [views] = useState(() => new Map<string, Values>());
  const key = page + '/' + (history.state?.viewId ?? 0);
  const values = useMemo(() => views.get(key) ?? new Map<string, unknown>(), [views, key]);
  useLayoutEffect(() => {
    views.delete(key);
    views.set(key, values);
    if (views.size > 30) views.delete(views.keys().next().value!);
  }, [views, key, values]);
  return <ViewContext.Provider value={values}>{children}</ViewContext.Provider>;
}

export function useViewState<T>(name: string, initial: T) {
  const values = useContext(ViewContext);
  const [value, setValue] = useState<T>(() => values?.has(name) ? values.get(name) as T : initial);
  useLayoutEffect(() => { values?.set(name, value); }, [values, name, value]);
  return [value, setValue] as const;
}

export function useListScroll(id: string | null, ready: boolean) {
  const values = useContext(ViewContext);
  useLayoutEffect(() => {
    const main = document.querySelector('main');
    if (!main || !ready) return;
    if (id) {
      main.scrollTop = 0;
      return;
    }
    main.scrollTop = Number(values?.get('scrollTop') ?? 0);
    const save = () => values?.set('scrollTop', main.scrollTop);
    main.addEventListener('scroll', save, {passive: true});
    return () => main.removeEventListener('scroll', save);
  }, [id, ready, values]);
}
