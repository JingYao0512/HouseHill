import { useEffect, useSyncExternalStore } from 'react';
import { useListScroll } from './useViewState';
import type { AppRoute } from '../types';

/**
 * 以 hash 當路由（#/config）。
 *
 * GitHub Pages 沒有 SPA fallback，直接用 path 路由重新整理會 404，
 * 因此設計稿指定用 HashRouter。這裡用原生 hashchange 實作，
 * 不額外引入 react-router 相依。
 */

/** 客服小幫手暫時隱藏。改成 true 就會恢復選單項目與 #/assistant。 */
export const SHOW_ASSISTANT: boolean = false;

export const ROUTES: readonly AppRoute[] = [
  'login',
  'config',
  'issues',
  'issue-create',
  'requirements',
  'troubleshooting',
  'release-notes',
  ...(SHOW_ASSISTANT ? (['assistant'] as const) : []),
  'admin',
];

const isRoute = (v: string): v is AppRoute => (ROUTES as readonly string[]).includes(v);

function locationParts() {
  return location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
}

export function routeFromHash(): AppRoute | null {
  const [page] = locationParts();
  return isRoute(page) ? page : null;
}

export function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn);
  window.addEventListener('popstate', fn);
  return () => {
    window.removeEventListener('hashchange', fn);
    window.removeEventListener('popstate', fn);
  };
}

export function hrefFor(page: AppRoute, id?: string | null) {
  return '#/' + page + (id ? '/' + encodeURIComponent(id) : '');
}

let nextView = Date.now();

export function navigate(page: AppRoute, id?: string | null, replace = false) {
  const hash = hrefFor(page, id);
  if (hash === location.hash && !history.state?.searchOpen) return;
  const state = {
    viewId: routeFromHash() === page ? history.state?.viewId ?? 0 : ++nextView,
    fromList: !!id && location.hash === hrefFor(page) && !history.state?.searchOpen,
  };
  if (replace) history.replaceState(state, '', hash);
  else history.pushState(state, '', hash);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useHashRoute(fallback: AppRoute): [AppRoute, typeof navigate] {
  const known = useSyncExternalStore(subscribe, routeFromHash);
  const route = known ?? fallback;
  useEffect(() => {
    if (!known) navigate(route, null, true);
  }, [known, route]);
  return [route, navigate];
}

/** 網址裡這一頁後面的編號；沒有時為 null。 */
export function useRouteId(page: AppRoute): string | null {
  useSyncExternalStore(subscribe, () => location.hash);
  const [current, raw] = locationParts();
  if (current !== page || !raw) return null;
  try { return decodeURIComponent(raw); } catch { return raw; }
}

export function useDetail(page: AppRoute, ready = true) {
  const id = useRouteId(page);
  useListScroll(id, ready && page !== 'issue-create');
  const select = (next: string | null) => {
    if (id || next) navigate(page, next, !next);
  };
  const back = () => history.state?.fromList ? history.back() : select(null);
  return { id, select, back };
}

export function useRecordDetail<T extends { id: string }>(page: AppRoute, records: T[]) {
  const { id, select, back } = useDetail(page, records.length > 0);
  const selected = records.find(record => record.id === id);
  return { selected, setSelected: (item: T | null) => select(item?.id ?? null), back, missing: !!id && !selected };
}
