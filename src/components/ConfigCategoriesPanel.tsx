import { useEffect, useMemo, useState } from 'react';
import { T } from '../tokens';
import { useApi } from '../hooks/useApi';
import { changeConfigCategories, fetchConfig, fetchConfigCategories, type ConfigCategories } from '../api';
import { arrange, categoryId, RETIRED, UNSORTED, type PlacedParam } from '../parameters';
import { Card, Notice, PanelHeader, PrimaryButton, SecondaryButton, errMsg } from './AdminUploadParts';
import { ConfigIcon } from './ConfigIcon';
import { ErrorState, LoadingState } from './States';

const NEW_SUB = '+';
/** 與後端 config_categories.py 的 MAX_SUB_NAME、MAX_PATH 相同 */
const MAX_SUB_NAME = 20;
const MAX_PATH = 200;
/** 一次顯示的筆數；其餘用搜尋或篩選縮小範圍 */
const PAGE = 60;

type Message = { tone: 'success' | 'error'; text: string } | null;

function move<V>(list: V[], from: number, to: number): V[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** 首頁方塊的順序。「已廢除」與「尚未分類」固定在最後，不列在這裡。 */
function TileOrder({ data, onSaved }: { data: ConfigCategories; onSaved: (d: ConfigCategories) => void }) {
  const saved = useMemo(
    () => data.categories.filter((c) => c.id !== RETIRED && c.id !== UNSORTED).map((c) => c.id), [data]);
  const names = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
  const [order, setOrder] = useState(saved);
  const [drag, setDrag] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Message>(null);
  useEffect(() => setOrder(saved), [saved]);

  const dirty = order.join() !== saved.join();
  const change = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    setOrder(move(order, from, to));
    setMsg(null);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      onSaved(await changeConfigCategories({ order }));
      setMsg({ tone: 'success', text: '已儲存，所有使用者都會看到這個順序。' });
    } catch (e) {
      setMsg({ tone: 'error', text: `儲存失敗：${errMsg(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-4">
      <h2 className="text-sm font-bold text-text">首頁方塊順序</h2>
      <p className="text-xs text-text-muted mt-0.5 mb-3">可拖曳，或用 ← → 調整，再按儲存。</p>
      <ol className="flex flex-wrap gap-2">
        {order.map((id, i) => (
          <li
            key={id}
            draggable
            onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(e) => {
              if (drag === null) return;
              e.preventDefault();
              if (drag !== i) { change(drag, i); setDrag(i); }
            }}
            onDragEnd={() => setDrag(null)}
            className="flex items-center gap-1 rounded-lg border border-border bg-bg pl-2 pr-1 py-1 text-[13px] font-semibold select-none cursor-grab"
            style={drag === i ? { background: T.accentBg, borderColor: T.accentBorder } : undefined}
          >
            <ConfigIcon name={id} className="w-7" />
            <span className="mx-1">{names[id]}</span>
            {([['←', '往前移', i - 1], ['→', '往後移', i + 1]] as const).map(([arrow, label, to]) => (
              <button key={arrow} type="button" aria-label={`${names[id]}${label}`} onClick={() => change(i, to)}
                disabled={to < 0 || to >= order.length}
                className="size-7 rounded-md bg-white border border-border text-text-sec disabled:opacity-40">
                {arrow}
              </button>
            ))}
          </li>
        ))}
      </ol>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex gap-2 mt-3">
        <PrimaryButton onClick={save} disabled={busy || !dirty}>{busy ? '儲存中…' : '儲存順序'}</PrimaryButton>
        <SecondaryButton onClick={() => { setOrder(saved); setMsg(null); }} disabled={busy || !dirty}>還原</SecondaryButton>
      </div>
    </Card>
  );
}

const field = 'bg-white border border-border rounded-lg px-2.5 py-2 text-[13px] min-w-0';

/** 選幾個項目，一次移到同一個分類，或填同一個選單位置。 */
function ItemPlaces({ data, items, onSaved }: {
  data: ConfigCategories;
  items: PlacedParam[];
  onSaved: (d: ConfigCategories) => void;
}) {
  const unsorted = items.filter((p) => p.category === UNSORTED).length;
  const [scope, setScope] = useState(unsorted ? UNSORTED : '');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [category, setCategory] = useState('');
  const [sub, setSub] = useState('');
  const [newSub, setNewSub] = useState('');
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Message>(null);

  const q = query.trim().toLowerCase();
  const shown = items.filter((p) =>
    (!scope || p.category === scope || categoryId(p.category, p.sub) === scope)
    && (!q || [p.uid, p.description, p.place, p.path].some((v) => v.toLowerCase().includes(q))));
  const visible = shown.slice(0, limit);
  // 只對目前篩選結果裡勾選的項目動作，看不到的不會被改到
  const chosen = shown.filter((p) => picked.has(p.uid)).map((p) => p.uid);
  const target = data.categories.find((c) => c.id === category);
  const subName = sub === NEW_SUB ? newSub.trim() : sub;

  const pick = (uids: string[], on: boolean) => {
    const next = new Set(picked);
    uids.forEach((uid) => on ? next.add(uid) : next.delete(uid));
    setPicked(next);
    setMsg(null);
  };
  const filter = (apply: () => void) => {
    apply();
    setLimit(PAGE);
    setMsg(null);
  };
  const save = async (change: Parameters<typeof changeConfigCategories>[0], done: string) => {
    setBusy(true);
    setMsg(null);
    try {
      onSaved(await changeConfigCategories(change));
      setPicked(new Set());
      setNewSub('');
      if (sub === NEW_SUB) setSub('');
      setMsg({ tone: 'success', text: done });
    } catch (e) {
      setMsg({ tone: 'error', text: `儲存失敗：${errMsg(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-sm font-bold text-text">項目的分類與選單位置</h2>
      {unsorted > 0
        ? <Notice tone="warn">有 {unsorted} 個項目尚未分類。使用者在首頁的「尚未分類」看得到它們。</Notice>
        : <p className="text-xs text-text-muted mt-0.5">所有項目都已分類。</p>}

      <div className="flex flex-wrap gap-2 mt-3">
        <select aria-label="篩選分類" className={field} value={scope} onChange={(e) => filter(() => setScope(e.target.value))}>
          <option value="">全部項目（{items.length}）</option>
          {unsorted > 0 && <option value={UNSORTED}>尚未分類（{unsorted}）</option>}
          {data.categories.filter((c) => c.id !== UNSORTED).map((c) => (
            <optgroup key={c.id} label={c.name}>
              <option value={c.id}>{c.name}（全部）</option>
              {c.subs.map((s) => <option key={s.id} value={categoryId(c.id, s.id)}>{c.name} › {s.name}</option>)}
            </optgroup>
          ))}
        </select>
        <input aria-label="搜尋項目" className={field + ' flex-1 basis-44'} placeholder="搜尋名稱、說明或位置"
          value={query} onChange={(e) => filter(() => setQuery(e.target.value))} />
      </div>

      {/* 清單很長：寬螢幕固定在上方，勾選後不必捲回來 */}
      <div className="mt-3 rounded-lg border border-border bg-bg p-3 grid gap-2.5 text-[13px] md:sticky md:top-0 md:z-10 md:shadow-md">
        <div className="font-semibold text-text" role="status">
          {chosen.length ? `已勾選 ${chosen.length} 項` : '先在下方勾選項目，再選擇要做的事'}
        </div>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          void save({ uids: chosen, category, sub: subName }, `已移動 ${chosen.length} 項。`);
        }}>
          <span className="w-16 text-text-sec">移到</span>
          <select aria-label="第一層" className={field} value={category}
            onChange={(e) => { setCategory(e.target.value); setSub(''); }}>
            <option value="">第一層…</option>
            {data.categories.filter((c) => c.id !== UNSORTED).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select aria-label="第二層" className={field} value={sub} disabled={!target} onChange={(e) => setSub(e.target.value)}>
            <option value="">第二層…</option>
            {target?.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value={NEW_SUB}>＋ 新增第二層</option>
          </select>
          {sub === NEW_SUB && (
            <input aria-label="新第二層的名稱" className={field} placeholder="新名稱" maxLength={MAX_SUB_NAME}
              value={newSub} onChange={(e) => setNewSub(e.target.value)} />
          )}
          <PrimaryButton disabled={busy || !chosen.length || !target || !subName}>移動</PrimaryButton>
        </form>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          void save({ uids: chosen, path }, path.trim() ? `已設定 ${chosen.length} 項的選單位置。` : `已清除 ${chosen.length} 項的選單位置。`);
        }}>
          <span className="w-16 text-text-sec">選單位置</span>
          <input aria-label="軟體介面的選單位置" className={field + ' flex-1 basis-44'} maxLength={MAX_PATH}
            placeholder="軟體裡的選單，例如：第一層選單 › 第二層選單（留空＝清除）" value={path} onChange={(e) => setPath(e.target.value)} />
          <PrimaryButton disabled={busy || !chosen.length}>套用</PrimaryButton>
        </form>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>

      <label className="flex items-center gap-3 mt-3 px-2 py-2 text-[13px] font-semibold text-text-sec">
        <input type="checkbox" className="size-4" disabled={!shown.length}
          checked={!!shown.length && chosen.length === shown.length}
          onChange={(e) => pick(shown.map((p) => p.uid), e.target.checked)} />
        全選目前篩選的 {shown.length} 項
      </label>
      <ul className="border-t border-border">
        {visible.map((p) => (
          <li key={p.uid} className="border-b border-border-light">
            <label className="flex items-start gap-3 px-2 py-2.5 cursor-pointer hover:bg-bg">
              <input type="checkbox" className="size-4 mt-1 shrink-0" checked={picked.has(p.uid)}
                onChange={(e) => pick([p.uid], e.target.checked)} />
              <span className="min-w-0 flex-1 text-[13px] leading-[1.6]" style={{ overflowWrap: 'anywhere' }}>
                <span className="font-mono text-accent-strong">{p.key}</span>
                <span className="block text-text">{p.description === '-' ? '（Excel 沒有說明）' : p.description}</span>
                <span className="block text-xs text-text-muted">{p.sheet} › {p.section}</span>
                <span className="block text-xs">
                  <b className={p.category === UNSORTED ? 'text-amber' : 'text-text-sec'}>{p.place}</b>
                  {p.path && <> · 選單位置：{p.path}</>}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="text-center text-[13px] text-text-muted py-6">沒有符合的項目</p>}
      {shown.length > visible.length && (
        <div className="mt-3 text-center">
          <SecondaryButton onClick={() => setLimit(limit + PAGE)}>再顯示 {Math.min(PAGE, shown.length - visible.length)} 項（共 {shown.length} 項）</SecondaryButton>
        </div>
      )}
    </Card>
  );
}

/** 後台：整理「設定指引」的分類。修改立即對所有使用者生效，重新上傳設定檔也不會遺失。 */
export default function ConfigCategoriesPanel() {
  const { data, loading, error, reload } = useApi(
    (signal) => Promise.all([fetchConfig(signal), fetchConfigCategories(signal)]), []);
  const [saved, setSaved] = useState<ConfigCategories | null>(null);
  const categories = saved ?? data?.[1] ?? null;
  const items = useMemo(() => arrange(data?.[0] ?? null, categories).items, [data, categories]);

  return (
    <div className="max-w-[860px]">
      <PanelHeader
        title="設定分類"
        subtitle="決定設定指引的方塊順序、每個項目屬於哪個分類，以及要到軟體的哪個選單設定。分類和設定檔分開保存，重新上傳 Excel 不會遺失；新項目會先列在「尚未分類」。"
      />
      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && categories && (
        <>
          <TileOrder data={categories} onSaved={setSaved} />
          <ItemPlaces data={categories} items={items} onSaved={setSaved} />
        </>
      )}
    </div>
  );
}
