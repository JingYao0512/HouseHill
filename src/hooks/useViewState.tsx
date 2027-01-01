import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppRoute } from '../types';

type Values = Map<string, unknown>;
const ViewContext = createContext<Values | null>(null);
const UnsavedContext = createContext<Values | null>(null);

/** 瀏覽器歷程只記錄編號。篩選和位置由登入後的元件保管，登出時一起清除。 */
export function ViewHistory({ page, children }: { page: AppRoute; children: ReactNode }) {
  const [views] = useState(() => new Map<string, Values>());
  const [unsaved] = useState<Values>(() => new Map());
  const key = page + '/' + (history.state?.viewId ?? 0);
  const values = useMemo(() => views.get(key) ?? new Map<string, unknown>(), [views, key]);
  useLayoutEffect(() => {
    views.delete(key);
    views.set(key, values);
    if (views.size > 30) views.delete(views.keys().next().value!);
  }, [views, key, values]);
  return (
    <UnsavedContext.Provider value={unsaved}>
      <ViewContext.Provider value={values}>{children}</ViewContext.Provider>
    </UnsavedContext.Provider>
  );
}

export function useViewState<T>(name: string, initial: T) {
  const values = useContext(ViewContext);
  const [value, setValue] = useState<T>(() => values?.has(name) ? values.get(name) as T : initial);
  useLayoutEffect(() => { values?.set(name, value); }, [values, name, value]);
  return [value, setValue] as const;
}

/**
 * 還沒儲存的編輯內容。換到其他頁再回來仍在，重新整理或登出就會清除。
 * 呼叫回傳的第三個函式表示已經存好或放棄，下次從頭開始。
 */
export function useUnsaved<T>(name: string) {
  const kept = useContext(UnsavedContext);
  const [value, setValue] = useState<T | null>(() => (kept?.get(name) as T | undefined) ?? null);
  const keep = (next: T | null) => {
    if (next === null) kept?.delete(name);
    else kept?.set(name, next);
  };
  return [value, setValue, keep] as const;
}

/** 某個編輯畫面有沒有還沒儲存的內容 */
export function useHasUnsaved(name: string) {
  return !!useContext(UnsavedContext)?.has(name);
}

/** 同一頁有好幾層時，各層分別記住捲動位置。回傳的函式讓下次進入某一層時從頭開始。 */
export function useLevelScroll(level: string, ready: boolean) {
  const values = useContext(ViewContext);
  const name = 'scroll/' + level;
  useLayoutEffect(() => {
    const main = document.querySelector('main');
    if (!main || !ready) return;
    main.scrollTop = Number(values?.get(name) ?? 0);
    const save = () => { values?.set(name, main.scrollTop); };
    main.addEventListener('scroll', save, {passive: true});
    return () => main.removeEventListener('scroll', save);
  }, [name, ready, values]);
  return (next: string) => { values?.delete('scroll/' + next); };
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
