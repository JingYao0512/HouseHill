import { useReport } from '../hooks/useReport';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hrefFor, navigate, subscribe } from '../hooks/useHashRoute';
import { findResults, loadIndex, scopes, type Scope } from '../search';

const isOpen = () => !!history.state?.searchOpen;
export function openSearch() {
  if (isOpen()) return;
  history.pushState({...history.state, searchOpen: true}, '', location.href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function highlight(value: string, term: string) {
  const index = value.toLowerCase().indexOf(term);
  if (index < 0) return value;
  return <>{value.slice(0, index)}<mark className="bg-amber-100 text-inherit">
    {value.slice(index, index + term.length)}</mark>{value.slice(index + term.length)}</>;
}

export default function GlobalSearch() {
  const report = useReport();
  const open = useSyncExternalStore(subscribe, isOpen);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef(0);
  const results = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<Awaited<ReturnType<typeof loadIndex>>>([]);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope | 'all'>('all');
  const [recent, setRecent] = useState<string[]>([]);
  const groups = useMemo(() => findResults(index, query), [index, query]);
  const visible = groups.filter(g => scope === 'all' || g.page === scope);
  const errors = index.filter(g => g.failed).map(g => scopes[g.page]);
  const changeQuery = (q: string) => {
    setQuery(q);
    scroll.current = 0;
    if (results.current) results.current.scrollTop = 0;
  };

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    if (el.showModal) el.showModal();
    else el.open = true;
    input.current?.select();
    const controller = new AbortController();
    loadIndex(controller.signal).then(data => {
      if (!controller.signal.aborted) setIndex(data);
    });
    return () => {
      controller.abort();
      el.close?.();
      setIndex([]);
    };
  }, [open, refresh]);
  useEffect(() => {
    if (results.current && index.length) results.current.scrollTop = scroll.current;
  }, [index]);
  if (!open) return null;

  return <dialog ref={dialog} aria-label="全站搜尋" onCancel={e => { e.preventDefault(); history.back(); }}
      className="m-auto p-0 w-[min(680px,94vw)] rounded-2xl bg-white text-text shadow-xl backdrop:bg-slate-900/40">
    <div className="flex flex-col max-h-[80dvh]">
      <div className="flex gap-2 p-4 items-center">
        <input ref={input} type="search" aria-label="全站關鍵字" placeholder="搜尋設定、錯誤訊息、需求或版本"
          className="flex-1 min-w-0 p-2.5 border border-border rounded-lg text-sm focus:border-accent"
          value={query} onChange={e => changeQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) results.current?.querySelector('a')?.click();
          }} />
        <button className="text-sm px-1 text-text-sec" onClick={() => history.back()}>關閉</button>
      </div>
      <div className="flex flex-wrap gap-1 px-4 pb-3 border-b border-border">
        {(['all', ...Object.keys(scopes)] as const).map(key => {
          const id = key as Scope | 'all';
          const n = groups.reduce((sum, g) => sum + (id === 'all' || g.page === id ? g.hits.length : 0), 0);
          return <button key={key} aria-pressed={scope === id}
            onClick={() => { setScope(id); changeQuery(query); }}
            className="rounded-lg px-2 py-1.5 text-xs text-text-sec aria-pressed:text-white aria-pressed:bg-primary">
            {id === 'all' ? '全部' : scopes[id]}{query.trim() && index.length > 0 ? ' ' + n : ''}
          </button>;
        })}
      </div>
      <div ref={results} className="overflow-y-auto p-4 text-sm">
        {!!errors.length && <div role="alert" className="mb-3 text-amber-800">
          {errors.join('、')} 載入失敗 <button onClick={() => setRefresh(v => v + 1)}>重試</button>
        </div>}
        {!query.trim() ? <div className="text-text-sec">
          <div className="mb-2">{recent.length ? '最近搜尋' : '試試以下關鍵字'}</div>
          {(recent.length ? recent : ['Port', '連線逾時', 'DICOM']).map(q =>
            <button key={q} className="p-2 mr-2 mb-1 bg-bg rounded-lg break-all" onClick={() => changeQuery(q)}>{q}</button>)}
          {!!recent.length && <button className="text-xs" onClick={() => setRecent([])}>清除紀錄</button>}
        </div> : !index.length ? '正在搜尋…' : !visible.length ?
          <div className="text-center py-6">
            <p className="text-text-sec mb-3">目前沒有符合的結果，可縮短關鍵字或使用錯誤碼。</p>
            {scope !== 'all' && <button className="text-accent mr-3" onClick={() => setScope('all')}>搜尋全部</button>}
            <button className="text-accent font-bold" onClick={() => report({query: query.trim()})}>建立異常回報</button>
          </div> :
          visible.map(({page, hits}) => <section key={page} className="mb-4">
            <h3 className="text-text-sec font-semibold text-xs mb-1">{scopes[page]} · {hits.length}</h3>
            {hits.slice(0, scope === 'all' ? 5 : hits.length).map(h =>
              <a key={h.id} href={hrefFor(page, h.id)} className="block py-2 px-2 hover:bg-blue-50 rounded-lg break-words"
                onClick={e => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  scroll.current = results.current?.scrollTop ?? 0;
                  setRecent(prev => [query.trim(), ...prev.filter(q => q !== query.trim())].slice(0, 5));
                  navigate(page, h.id);
                }}>
                <div className="font-semibold line-clamp-2">{highlight(h.title, h.term)}</div>
                <div className="text-xs text-text-sec mt-1">{highlight(h.detail, h.term)} · {h.label}
                  {h.excerpt && <> · {highlight(h.excerpt, h.term)}</>}
                </div>
              </a>)}
            {scope === 'all' && hits.length > 5 && <button className="text-accent text-xs p-2" onClick={() => {
              setScope(page); changeQuery(query);
            }}>查看全部 {hits.length} 筆{scopes[page]} →</button>}
          </section>)}
        {!!visible.length && <button className="p-2 text-accent font-semibold" onClick={() => report({query: query.trim()})}>仍未解決，建立回報 →</button>}
      </div>
    </div>
  </dialog>;
}
