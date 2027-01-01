import './Config.css';
import './Troubleshooting.css';
import { useMemo, useState } from 'react';
import { fetchArticles, fetchIssues, type ArticleListItem } from '../api';
import { CATEGORIES, categoryOf, findArticles, issuesToWrite } from '../articles';
import ArticleEditor, { isEditorTarget, NEW } from '../components/ArticleEditor';
import ArticleView from '../components/ArticleView';
import { ConfigIcon } from '../components/ConfigIcon';
import { MobileNav } from '../components/MobileNav';
import { NavHeader } from '../components/NavHeader';
import { PrivateImage } from '../components/PrivateImage';
import { RepairHut } from '../components/RepairHut';
import { ErrorState, LoadingState } from '../components/States';
import { TopBar } from '../components/TopBar';
import { SearchIcon } from '../components/icons';
import { useApi } from '../hooks/useApi';
import { navigate, useDetail } from '../hooks/useHashRoute';
import { useIsMobile } from '../hooks/useMediaQuery';
import { useReport } from '../hooks/useReport';
import { useHasUnsaved, useViewState } from '../hooks/useViewState';
import type { PageId } from '../types';

interface Props {
  onNav: (id: PageId) => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isManager?: boolean;
  onAdminClick?: () => void;
}

/** 提醒開發者：解決過的問題最適合寫成文章，原因和處理方式都已經有了 */
function UnwrittenIssues({ articles }: { articles: ArticleListItem[] }) {
  const { data } = useApi((signal) => fetchIssues({}, signal), []);
  const [open, setOpen] = useState(false);
  const issues = useMemo(() => issuesToWrite(data ?? [], articles), [data, articles]);
  if (!issues.length) return null;
  return (
    <div className="ts-remind">
      <ConfigIcon name="fix.healed" color="exam" />
      <span>有 {issues.length} 件已解決的回報，還沒寫成文章</span>
      <button type="button" className="ts-cta small plain" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '收起來' : '看看'}
      </button>
      {open && (
        <ul>
          {issues.map((issue) => (
            <li key={issue.id}>
              <span>{issue.title}</span>
              <button type="button" className="ts-cta small" onClick={() => navigate('troubleshooting', `${NEW}:${issue.id}`)}
                aria-label={`把「${issue.title}」寫成文章`}>寫成文章</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ArticleCard({ article, onOpen }: { article: ArticleListItem; onOpen: () => void }) {
  const category = categoryOf(article.category);
  const product = [article.product, article.version].filter(Boolean).join(' ');
  return (
    <li>
      <button type="button" className="ts-card" data-cat={category.color} onClick={onOpen}>
        <ConfigIcon name={category.icon} color={category.color} />
        <span className="ts-card-text">
          <strong>{article.title}</strong>
          {article.snippet && <span>{article.snippet}</span>}
          <span className="ts-meta">
            {article.status === 'draft' && <span className="ts-pill" data-tone="warn">草稿</span>}
            {product && <span className="ts-pill">{product}</span>}
            {!!article.steps && <span className="ts-pill">{article.steps} 個步驟</span>}
            <span className="ts-pill">{article.verified_at ? `${article.verified_at} 驗證` : '尚未註明驗證日期'}</span>
          </span>
        </span>
        {article.cover && <span className="ts-shot"><PrivateImage slug={article.slug} name={article.cover} alt="" /></span>}
      </button>
    </li>
  );
}

function Home({ articles, canEdit, onOpen }: {
  articles: ReturnType<typeof useApi<ArticleListItem[]>>;
  canEdit: boolean;
  onOpen: (slug: string) => void;
}) {
  const report = useReport();
  const [search, setSearch] = useViewState('query', '');
  const [chosen, setChosen] = useViewState('category', '');
  const unfinished = useHasUnsaved(NEW);
  const all = useMemo(() => articles.data ?? [], [articles.data]);
  // 依固定順序列出有文章的分類；清單以外的舊分類排在後面
  const tiles = useMemo(() => {
    const counts = new Map<string, number>();
    all.forEach((a) => {
      const { value } = categoryOf(a.category);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    });
    const order = CATEGORIES.map((c) => c.value);
    const rank = (value: string) => { const i = order.indexOf(value); return i < 0 ? order.length : i; };
    return [...counts].sort(([a], [b]) => rank(a) - rank(b)).map(([value, count]) => ({ ...categoryOf(value), count }));
  }, [all]);
  const category = tiles.some((t) => t.value === chosen) ? chosen : '';
  const found = useMemo(
    () => findArticles(all, search).filter((a) => !category || categoryOf(a.category).value === category),
    [all, search, category]);

  return (
    <>
      <div className="cfg-cover ts-cover">
        <RepairHut />
        <div className="cfg-frame">
          <h1>故障排除</h1>
          <p>東西壞了？先來修理小屋找找看</p>
          <div className="cfg-search">
            <SearchIcon width={20} height={20} className="shrink-0" />
            <input type="search" aria-label="搜尋文章" placeholder="貼上錯誤訊息，或描述狀況" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="清除搜尋">×</button>}
          </div>
          {canEdit && (
            <button type="button" className="ts-cta mt-[18px]" onClick={() => navigate('troubleshooting', NEW)}>
              {unfinished ? '繼續寫文章' : '＋ 新增文章'}
            </button>
          )}
        </div>
      </div>
      <div className="cfg-frame cfg-body">
        {articles.loading && !articles.data && <LoadingState />}
        {articles.error && <ErrorState message={articles.error} onRetry={articles.reload} />}
        {articles.data && (
          <>
            {canEdit && <UnwrittenIssues articles={all} />}
            {!search.trim() && (
              <ul className="cfg-tiles ts-tiles">
                {tiles.map((t) => (
                  <li key={t.value} data-cat={t.color}>
                    <button type="button" className="cfg-tile" aria-pressed={category === t.value}
                      onClick={() => setChosen(category === t.value ? '' : t.value)}>
                      <ConfigIcon name={t.icon} color={t.color} />
                      <span className="cfg-tile-name">{t.label} <span className="cfg-count">{t.count} 篇</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <h2 className="cfg-group" role="status">
              {search.trim() ? `找到 ${found.length} 篇` : category ? categoryOf(category).label : '全部文章'}
              {category && <button type="button" className="ts-link" onClick={() => setChosen('')}>看全部分類</button>}
            </h2>
            {found.length ? (
              <ul>{found.map((a) => <ArticleCard key={a.slug} article={a} onOpen={() => onOpen(a.slug)} />)}</ul>
            ) : (
              <div className="cfg-nothing">
                <ConfigIcon name="fix.search" color="system" />
                <strong>{search.trim() ? '找不到相關文章' : '還沒有故障排除文章'}</strong>
                {search.trim() && (
                  <>
                    換個關鍵字，或直接告訴我們
                    <button type="button" className="ts-cta small mt-3" onClick={() => report({ query: search.trim() })}>建立異常回報</button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Body({ isManager = false }: Props) {
  const [version, setVersion] = useState(0);
  const articles = useApi<ArticleListItem[]>((signal) => fetchArticles({ index: true }, signal), [version]);
  const { id, select } = useDetail('troubleshooting', !!articles.data);
  // 看完文章或編輯完回到列表時重新讀取，才會看到剛才的新增、修改或刪除
  const [last, setLast] = useState(id);
  if (last !== id) {
    setLast(id);
    if (!id) setVersion((n) => n + 1);
  }
  if (id && isEditorTarget(id)) {
    return isManager ? <ArticleEditor key={id} target={id} /> : (
      <div className="cfg-frame cfg-body"><ErrorState message="只有開發者和管理員可以編輯文章。" /></div>
    );
  }
  if (id) return <ArticleView key={id} slug={id} canEdit={isManager} />;
  return <Home articles={articles} canEdit={isManager} onOpen={select} />;
}

export default function Troubleshooting(props: Props) {
  const { onNav, onLogout, isAdmin, onAdminClick } = props;
  const isMobile = useIsMobile();
  return (
    <div className="w-full h-full flex flex-col bg-bg font-sans">
      <TopBar />
      <NavHeader active="troubleshooting" onNav={onNav} onLogout={onLogout} isAdmin={isAdmin}
        onAdminClick={onAdminClick} mobile={isMobile} />
      <main className="flex-1 overflow-y-auto">
        <div className="cfg-page ts-page"><Body {...props} /></div>
      </main>
      {isMobile && <MobileNav active="troubleshooting" onNav={onNav} />}
    </div>
  );
}
