import { useState } from 'react';
import { deleteArticle, fetchArticle, markArticleSolved, type ArticleContent, type ArticleFull } from '../api';
import { categoryOf } from '../articles';
import { useApi } from '../hooks/useApi';
import { navigate } from '../hooks/useHashRoute';
import { useReport } from '../hooks/useReport';
import { ArticleHeader } from './ArticleHeader';
import { EDIT } from './ArticleEditor';
import { ArticleImages } from './ArticleImages';
import { ConfigReferences } from './ConfigReferences';
import Dialog, { DialogButton } from './Dialog';
import { ArticleHtml, PrivateImage } from './PrivateImage';
import { ErrorState, LoadingState } from './States';

function Steps({ slug, content }: { slug: string; content: ArticleContent }) {
  const [zoomed, setZoomed] = useState('');
  const [copied, setCopied] = useState('');
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('已複製');
    } catch {
      setCopied('複製失敗');
    }
    window.setTimeout(() => setCopied(''), 1600);
  };
  const caption = (name: string) => content.images.find((i) => i.name === name)?.caption ?? '';
  const picture = (name: string) => name && (
    <figure className="ts-figure">
      <button type="button" className="ts-shot" aria-label={`放大圖片${caption(name) && '：' + caption(name)}`} onClick={() => setZoomed(name)}>
        <PrivateImage slug={slug} name={name} alt={caption(name)} />
      </button>
      {caption(name) && <figcaption>{caption(name)}</figcaption>}
    </figure>
  );
  const shown = new Set([...content.errors, ...content.steps].map((item) => item.image));
  // 錯誤訊息的圖若步驟裡也有，就不重複放
  const inSteps = new Set(content.steps.map((s) => s.image));
  const others = content.images.filter((i) => !shown.has(i.name));
  return (
    <>
      <p className="ts-lead">{content.symptoms}</p>
      {content.errors.map((e, i) => (
        <div key={i} className="ts-error read">
          <div>
            <pre className="ts-code">{e.text}</pre>
            <button type="button" className="ts-link" onClick={() => copy(e.text)}>{copied || '複製錯誤訊息'}</button>
          </div>
          {!inSteps.has(e.image) && picture(e.image)}
        </div>
      ))}
      {content.causes.length > 0 && (
        <>
          <h2>為什麼會這樣</h2>
          {content.causes.map((c, i) => <p key={i} className="ts-text">{c.text}</p>)}
        </>
      )}
      {content.steps.length > 0 && <h2>照著做</h2>}
      <ol>
        {content.steps.map((s, i) => (
          <li key={i} className="ts-step read">
            <span className="ts-number" aria-hidden="true">{i + 1}</span>
            <div>
              {s.title && <h3>{s.title}</h3>}
              {s.action && <p className="ts-text">{s.action}</p>}
              {s.expected && <p className="ts-expected">完成後：{s.expected}</p>}
            </div>
            {picture(s.image)}
          </li>
        ))}
      </ol>
      {others.length > 0 && (
        <>
          <h2>其他圖片</h2>
          <div className="ts-pics">{others.map((i) => <div key={i.name}>{picture(i.name)}</div>)}</div>
        </>
      )}
      {zoomed && (
        <Dialog wide title={caption(zoomed) || '圖片'} onClose={() => setZoomed('')}
          footer={<DialogButton onClick={() => setZoomed('')}>關閉</DialogButton>}>
          <PrivateImage slug={slug} name={zoomed} alt={caption(zoomed)} className="w-full rounded-[8px]" />
        </Dialog>
      )}
    </>
  );
}

function Solved({ article }: { article: ArticleFull }) {
  const report = useReport();
  const [done, setDone] = useState(!!article.solved_by_me);
  const [count, setCount] = useState(article.solved_count ?? 0);
  const [error, setError] = useState('');
  const mark = async () => {
    setError('');
    try {
      await markArticleSolved(article.slug);
      setDone(true);
      setCount((n) => n + 1);
    } catch {
      setError('沒有記錄成功，請再按一次。');
    }
  };
  return (
    <section className="ts-panel ts-solved" data-cat="exam">
      <strong role="status">{done ? '太好了，已記下這篇有幫助' : '這樣有解決嗎？'}</strong>
      {!done && <button type="button" className="ts-cta small" onClick={mark}>解決了</button>}
      <button type="button" className="ts-cta small plain" onClick={() => report({ article: article.slug })}>還是不行，建立回報</button>
      {count > 0 && <span className="ts-why">{count} 人用這篇解決了問題</span>}
      {error && <span role="alert" className="ts-warn">{error}</span>}
    </section>
  );
}

export default function ArticleView({ slug, canEdit }: { slug: string; canEdit: boolean }) {
  const { data: article, loading, error, reload } = useApi<ArticleFull>((signal) => fetchArticle(slug, signal), [slug]);
  const [failed, setFailed] = useState('');
  const remove = async () => {
    if (!window.confirm(`確定刪除「${article!.title}」？文章和圖片都會刪除，無法復原。`)) return;
    try {
      await deleteArticle(slug);
      navigate('troubleshooting', null, true);
    } catch (e) {
      setFailed((e as Error).message || '刪除失敗，請重試。');
    }
  };
  if (!article) {
    return (
      <div className="cfg-frame cfg-body">
        <button type="button" className="ts-link" onClick={() => navigate('troubleshooting', null, true)}>← 返回列表</button>
        {loading && <LoadingState />}
        {error && <ErrorState message={error === 'Not found' ? '找不到這篇文章，可能已經刪除。' : error} onRetry={reload} />}
      </div>
    );
  }
  const category = categoryOf(article.category);
  const facts = [
    category.label,
    [article.product, article.version].filter(Boolean).join(' ') || '未註明適用產品',
    article.verified_at ? `${article.verified_at} 驗證` : '尚未註明驗證日期',
  ];
  return (
    <>
      <ArticleHeader name={article.title} note={facts.join('・')} icon={category.icon} color={category.color}>
        {canEdit && (
          <div className="ts-actions">
            {article.status === 'draft' && <span className="ts-pill" data-tone="warn">草稿</span>}
            <button type="button" className="ts-cta small" onClick={() => navigate('troubleshooting', EDIT + slug)}>編輯</button>
            <button type="button" className="ts-link" data-tone="danger" onClick={remove}>刪除</button>
          </div>
        )}
      </ArticleHeader>
      <div className="cfg-frame cfg-body">
        {failed && <div role="alert" className="ts-alert">{failed}</div>}
        <article className="ts-panel ts-read" data-cat={category.color}>
          {article.content ? <Steps slug={slug} content={article.content} /> : (
            <>
              <ArticleHtml html={article.html_body} />
              <ArticleImages slug={slug} attachments={article.attachments ?? []} canEdit={canEdit} onChanged={reload} />
            </>
          )}
          {article.related_config_keys.length > 0 && (
            <>
              <h2>相關設定</h2>
              <div className="flex flex-wrap gap-1.5"><ConfigReferences names={article.related_config_keys} /></div>
            </>
          )}
        </article>
        <Solved key={slug} article={article} />
      </div>
    </>
  );
}
