import './Config.css';
import { CartoonHills } from '../components/CartoonHills';
import { ConfigIcon } from '../components/ConfigIcon';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { TopBar } from '../components/TopBar';
import { NavHeader } from '../components/NavHeader';
import { MobileNav } from '../components/MobileNav';
import MissingDetail from '../components/MissingDetail';
import { ErrorState, LoadingState } from '../components/States';
import { ChevronDown, SearchIcon } from '../components/icons';
import { fetchArticles, fetchConfig, fetchConfigCategories, type ArticleListItem } from '../api';
import { useApi } from '../hooks/useApi';
import { hrefFor, navigate, useRouteId } from '../hooks/useHashRoute';
import { useIsMobile } from '../hooks/useMediaQuery';
import { useLevelScroll, useViewState } from '../hooks/useViewState';
import {
  arrange, categoryId, parseTarget, resolveParam, RETIRED, UNSORTED, type CategoryTile, type PlacedParam,
} from '../parameters';
import type { PageId } from '../types';

/*
 * 設定指引：第一層類別 → 第二層類別 → 設定項目。
 * 位置都在網址裡（見 parameters.ts 的 parseTarget），所以重新整理會停在同一層；
 * 展開的項目用完整位置當網址，其他頁面的舊連結也走同一條路。
 */

interface Props {
  onNav: (id: PageId) => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isManager?: boolean;
  onAdminClick?: () => void;
}

const isBlank = (v: string) => !v || v.trim() === '' || v.trim() === '-';

/**
 * 在分隔符號（, ; / \）後面加上換行點，讓清單在項目之間換行，
 * 而不是把 `14INX17IN|1` 這類項目從中間切斷。<wbr> 不含字元，複製文字時不會多出東西。
 */
function Breakable({ text }: { text: string }) {
  return (
    <>
      {text.split(/([,;/\\])/).map((s, i) =>
        i % 2 === 1 ? <Fragment key={i}>{s}<wbr /></Fragment> : s
      )}
    </>
  );
}

function matches(p: PlacedParam, q: string) {
  return [p.key, p.description, p.default, p.options, p.attribute, p.section, p.sheet, p.place, p.path]
    .some((x) => x?.toLowerCase().includes(q));
}

/** 同一頁內的連結；按住 Ctrl 等鍵時照瀏覽器原本的行為開新分頁。 */
function Go({ to, onGo, className, children }: {
  to: string | null;
  onGo: (to: string | null) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={hrefFor('config', to)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onGo(to);
      }}
    >
      {children}
    </a>
  );
}

function CfgSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="cfg-search">
      <SearchIcon width={20} height={20} className="shrink-0" />
      <input
        aria-label="搜尋設定"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="搜尋設定，例如 DICOM、Port"
      />
      {value && <button onClick={() => onChange('')} aria-label="清除搜尋">×</button>}
    </div>
  );
}

// ── 第一層、第二層：方塊 ─────────────────────────────────────────────

function Tile({ to, onGo, name, count, hint }: {
  to: string;
  onGo: (to: string | null) => void;
  name: string;
  count: number;
  hint?: string;
}) {
  return (
    <li data-cat={parseTarget(to).category}>
      <Go to={to} onGo={onGo} className="cfg-tile">
        <ConfigIcon name={to} />
        <span className="cfg-tile-name">{name} <span className="cfg-count">{count} 項</span></span>
        {hint && <span className="cfg-tile-hint">{hint}</span>}
      </Go>
    </li>
  );
}

function Home({ tiles, onGo }: { tiles: CategoryTile[]; onGo: (to: string | null) => void }) {
  const retired = tiles.find((t) => t.id === RETIRED);
  return (
    <>
      <ul className="cfg-tiles">
        {tiles.filter((t) => t !== retired).map((t) => (
          <Tile key={t.id} to={t.id} onGo={onGo} name={t.name} count={t.count}
            hint={t.id === UNSORTED ? '還沒歸類的設定' : t.subs.map((s) => s.name).join('、')} />
        ))}
      </ul>
      {retired && (
        <div data-cat={RETIRED}>
          <Go to={RETIRED} onGo={onGo} className="cfg-retired">
            <ConfigIcon name={RETIRED} />
            <strong>{retired.name}</strong> {retired.count} 項
            <span className="cfg-retired-note">軟體已不再使用，保留供查詢</span>
          </Go>
        </div>
      )}
    </>
  );
}

// ── 第三層：設定項目 ─────────────────────────────────────────────────

const WHERE = {
  ui: { label: '可在軟體介面設定', icon: 'M2.5 4.5h19v12.5h-19zM8 21h8M12 17v4' },
  file: { label: '修改設定檔', icon: 'M5 2.5h9l5 5v14H5zM8.5 12h7M8.5 16h5' },
  unknown: { label: '未註明能否在介面設定', icon: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM9.5 9.5a2.6 2.6 0 1 1 3.5 2.5q-1 .5-1 1.7M12 17h.1' },
  retired: { label: '軟體已不再使用', icon: 'M4 4.5h16v5H4zM5.5 9.5v10h13v-10M10 13h4' },
};

/** 只陳述 Excel 寫的內容：F 欄是 YES／NO 才下結論，其餘一律「未註明」。有選單位置就一定在介面裡。 */
function whereToSet(p: PlacedParam): keyof typeof WHERE {
  if (p.category === RETIRED) return 'retired';
  const mark = p.ui_settable?.trim().toUpperCase();
  if (p.path || mark === 'YES') return 'ui';
  return mark === 'NO' ? 'file' : 'unknown';
}

function Where({ p }: { p: PlacedParam }) {
  const kind = whereToSet(p);
  return (
    <span className="cfg-where" data-kind={kind}>
      <b>
        <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d={WHERE[kind].icon} /></svg>
        {WHERE[kind].label}
      </b>
      {p.path && <span className="cfg-path">{p.path}</span>}
      <span>設定檔 <span className="font-mono">{p.sheet} › {p.section}</span></span>
    </span>
  );
}

function CfgRow({ p, open, onToggle, related }: {
  p: PlacedParam;
  open: boolean;
  onToggle: () => void;
  related: ArticleListItem[];
}) {
  const [copied, setCopied] = useState('');
  const blank = isBlank(p.default);
  const text = blank ? p.key : `${p.key} = ${p.default.trim()}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('已複製');
    } catch {
      setCopied('複製失敗');
    }
    setTimeout(() => setCopied(''), 1600);
  };

  useEffect(() => {
    if (open) document.getElementById(p.uid)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, p.uid]);

  return (
    <li id={p.uid}>
      <button className="cfg-row" aria-expanded={open} onClick={onToggle}>
        <span>
          {/* 保留 Excel 儲存格內的換行 */}
          <span className="cfg-desc">{isBlank(p.description) ? '（Excel 沒有說明）' : p.description.trim()}</span>
          <span className="cfg-key">{p.key}</span>
        </span>
        <span className={'cfg-cell' + (isBlank(p.options) ? ' cfg-empty' : '')}>
          <span className="cfg-label">可填值</span>
          <span className="cfg-options">{isBlank(p.options) ? '—' : <Breakable text={p.options.trim()} />}</span>
        </span>
        <span className="cfg-cell">
          <span className="cfg-label">預設值</span>
          <span className="cfg-default">{blank ? '—' : <Breakable text={p.default.trim()} />}</span>
        </span>
        <span className="cfg-cell">
          <span className="cfg-label">去哪設定</span>
          <Where p={p} />
        </span>
        <ChevronDown className="cfg-chevron" />
      </button>
      {open && (
        <div className="cfg-more">
          <div className="cfg-copy">
            <code>{text}</code>
            <button onClick={copy}>{copied || (blank ? '僅複製名稱' : '複製')}</button>
          </div>
          <span>類型 <span className="font-mono">{isBlank(p.attribute) ? '—' : p.attribute}</span></span>
          <button className="cfg-link" onClick={() => navigate('issue-create', p.uid)}>回報此參數的異常 →</button>
          {related.length > 0 && (
            <div className="w-full">
              相關故障排除
              {related.map((a) => (
                <button key={a.slug} className="cfg-link cfg-article" onClick={() => navigate('troubleshooting', a.slug)}>
                  {a.title} →
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function CfgList({ items, open, onToggle, related }: {
  items: PlacedParam[];
  open: string;
  onToggle: (uid: string) => void;
  related: Map<string, ArticleListItem[]>;
}) {
  return (
    <div className="cfg-list" data-cat={items[0].category}>
      <div className="cfg-columns" aria-hidden="true">
        <span>設定項目</span><span>可填值</span><span>預設值</span><span>去哪裡設定</span><span />
      </div>
      <ul>
        {items.map((p, i) => (
          <CfgRow key={p.uid + i} p={p} open={open === p.uid} onToggle={() => onToggle(p.uid)}
            related={related.get(p.uid) ?? []} />
        ))}
      </ul>
    </div>
  );
}

// ── 頁首：首頁是風景，往下的層級是麵包屑 ─────────────────────────────

function LevelHeader({ id, trail, note, heading, onGo, children }: {
  id: string;
  /** 首頁之後的每一層；最後一個是目前位置 */
  trail: { name: string; to: string }[];
  note: string;
  heading: RefObject<HTMLHeadingElement>;
  onGo: (to: string | null) => void;
  children: ReactNode;
}) {
  return (
    <div className="cfg-level" data-cat={parseTarget(id).category}>
      <div className="cfg-frame">
        <nav aria-label="目前位置">
          <ol className="cfg-crumb">
            <li><Go to={null} onGo={onGo}>設定指引</Go></li>
            {trail.map((t, i) => (
              <li key={t.to}>
                {i < trail.length - 1 ? <Go to={t.to} onGo={onGo}>{t.name}</Go> : <span aria-current="page">{t.name}</span>}
              </li>
            ))}
          </ol>
        </nav>
        <div className="cfg-head">
          <ConfigIcon name={id} />
          <div className="cfg-title">
            <h1 ref={heading} tabIndex={-1}>{trail[trail.length - 1].name}</h1>
            <p>{note}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function CfgBody() {
  const routeId = useRouteId('config');
  // 分類讀不到時仍列出全部項目（都在「尚未分類」），不讓整頁失效
  const { data, loading, error, reload } = useApi(
    (signal) => Promise.all([fetchConfig(signal), fetchConfigCategories(signal).catch(() => null)]),
    []
  );
  const articles = useApi<ArticleListItem[]>((signal) => fetchArticles({}, signal), []);
  const { items, tiles } = useMemo(() => arrange(data?.[0] ?? null, data?.[1] ?? null), [data]);

  const target = parseTarget(routeId);
  const opened = target.uid ? items.find((p) => p.uid === target.uid) : undefined;
  const { category, sub } = opened ?? target;
  const tile = tiles.find((t) => t.id === category);
  const subTile = tile?.subs.find((s) => s.id === sub);
  const level = categoryId(category, sub);
  const missing = !!data && !!routeId && (!tile || (!!sub && !subTile));

  // 搜尋文字只屬於輸入時所在的位置：從別處開連結進來時直接顯示該項目，返回時搜尋結果還在。
  const here = routeId ?? '';
  const [search, setSearch] = useViewState('search', { text: '', at: '' });
  const [found, setFound] = useViewState('found', '');
  const text = search.at === here ? search.text : '';
  const query = text.trim().toLowerCase();

  const groups = useMemo(() => {
    if (!query) return [];
    // 名稱完全相符的排最前面；已廢除的排最後
    const rank = (p: PlacedParam) => p.category === RETIRED ? 2 : p.key.toLowerCase() === query ? 0 : 1;
    const out = new Map<string, PlacedParam[]>();
    items.filter((p) => matches(p, query)).sort((a, b) => rank(a) - rank(b))
      .forEach((p) => out.set(p.place, [...(out.get(p.place) ?? []), p]));
    return [...out.values()];
  }, [items, query]);

  /** 設定項目 → 有引用它的故障排除文章 */
  const related = useMemo(() => {
    const m = new Map<string, ArticleListItem[]>();
    (articles.data ?? []).forEach((a) => (a.related_config_keys ?? []).forEach((k) => {
      for (const p of resolveParam(items, k)) m.set(p.uid, [...(m.get(p.uid) ?? []), a]);
    }));
    return m;
  }, [articles.data, items]);

  const forgetScroll = useLevelScroll(query ? 'search' : level, !!data);
  const goDown = (to: string | null) => { forgetScroll(to ?? ''); navigate('config', to); };
  const goUp = (to: string | null) => navigate('config', to);

  // 換到另一層後，鍵盤與報讀軟體的焦點移到新的標題
  const heading = useRef<HTMLHeadingElement>(null);
  const lastLevel = useRef(level);
  useEffect(() => {
    if (lastLevel.current !== level) heading.current?.focus({ preventScroll: true });
    lastLevel.current = level;
  }, [level]);

  const searchBox = (
    <CfgSearch value={text} onChange={(value) => { setFound(''); setSearch({ text: value, at: here }); }} />
  );
  const showItems = !!tile && (!!subTile || !tile.subs.length);
  const shown = showItems ? items.filter((p) => p.category === category && p.sub === sub) : [];
  const trail = tile ? [{ name: tile.name, to: tile.id }, ...(subTile ? [{ name: subTile.name, to: level }] : [])] : [];

  return (
    <div className="cfg-page">
      {tile ? (
        <LevelHeader id={level} trail={trail} heading={heading} onGo={goUp}
          note={showItems ? `${shown.length} 項，修改設定後需重啟服務方能生效`
            : [tile.note, `${tile.count} 項`].filter(Boolean).join('，')}>
          {searchBox}
        </LevelHeader>
      ) : (!routeId || missing) && (  // 直接開啟某一層時，讀完才知道標題；先不閃一下首頁的風景
        <div className="cfg-cover">
          <CartoonHills />
          <div className="cfg-frame">
            <h1 ref={heading} tabIndex={-1}>設定指引</h1>
            <p>想改什麼設定呢？先選一個類別</p>
            {searchBox}
          </div>
        </div>
      )}
      <div className="cfg-frame cfg-body">
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={reload} />}
        {!loading && !error && data && (
          <>
            {!Array.isArray(data[1]?.categories) && (
              <div role="alert" className="cfg-notice">
                分類讀取失敗，先列出全部項目。<button className="cfg-link" onClick={reload}>重試</button>
              </div>
            )}
            {query ? (
              <>
                <p role="status" className="cfg-found">
                  {groups.length ? `找到 ${groups.reduce((n, g) => n + g.length, 0)} 項` : ''}
                </p>
                {groups.map((g) => {
                  const to = categoryId(g[0].category, g[0].sub);
                  return (
                    <section key={to} data-cat={g[0].category}>
                      <h2 className="cfg-group">
                        <ConfigIcon name={to} />
                        <Go to={to} onGo={goDown}>{g[0].place}</Go>
                        <span>{g.length} 項</span>
                      </h2>
                      <CfgList items={g} open={found} related={related}
                        onToggle={(uid) => setFound(found === uid ? '' : uid)} />
                    </section>
                  );
                })}
                {!groups.length && (
                  <div className="cfg-nothing">
                    <ConfigIcon name={UNSORTED} />
                    <strong>找不到「{text.trim()}」相關的設定</strong>
                    試試其他關鍵字，或到「故障排除」搜尋
                  </div>
                )}
              </>
            ) : missing ? (
              <MissingDetail name="設定" back={() => navigate('config', null, true)} />
            ) : showItems ? (
              <CfgList items={shown} open={target.uid} related={related}
                onToggle={(uid) => navigate('config', target.uid === uid ? level : uid, true)} />
            ) : tile ? (
              <ul className="cfg-tiles">
                {tile.subs.map((s) => (
                  <Tile key={s.id} to={categoryId(tile.id, s.id)} onGo={goDown} name={s.name} count={s.count} />
                ))}
              </ul>
            ) : items.length ? (
              <Home tiles={tiles} onGo={goDown} />
            ) : (
              <div className="cfg-nothing"><strong>目前沒有設定資料</strong></div>
            )}
            {!tile && !query && (
              <p className="cfg-info">
                <span>適用版本　{data[1]?.product_version || '未註明'}</span>
                <span>修改設定後需重啟服務方能生效</span>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function Config({ onNav, onLogout, isAdmin, onAdminClick }: Props) {
  const isMobile = useIsMobile();
  return (
    <div className="w-full h-full flex flex-col bg-bg font-sans">
      <TopBar />
      <NavHeader active="config" onNav={onNav} onLogout={onLogout} isAdmin={isAdmin}
        onAdminClick={onAdminClick} mobile={isMobile} />
      <main className="flex-1 overflow-y-auto">
        <CfgBody />
      </main>
      {isMobile && <MobileNav active="config" onNav={onNav} />}
    </div>
  );
}
