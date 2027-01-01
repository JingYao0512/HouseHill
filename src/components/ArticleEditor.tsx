import { useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  ApiError, articleImagePath, createArticleAiDraft, fetchArticle, fetchArticleAiConfig, fetchArticleImage, fetchIssue,
  saveArticle, type ArticleAiConfig,
} from '../api';
import { checkPicture, toBase64, type Mark } from '../articleImage';
import {
  CATEGORIES, categoryOf, draftFromAi, draftFromArticle, draftToInput, emptyStep, manualDraft, newId, newPicture,
  newPictureName, notesFromIssue, todos, type Draft, type DraftStep, type Notes, type Picture, type Source,
} from '../articles';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { navigate } from '../hooks/useHashRoute';
import { useUnsaved } from '../hooks/useViewState';
import { prepareForAi } from '../requirementPrivacy';
import { softwareStyle } from '../tokens';
import { ArticleHeader } from './ArticleHeader';
import { ConfigIcon } from './ConfigIcon';
import Dialog, { DialogButton } from './Dialog';
import ImageMasker from './ImageMasker';
import { SentText } from './RequirementAiSteps';
import { ErrorState, LoadingState } from './States';

/*
 * 新增與編輯故障排除文章。
 *   :new、:new:<回報編號>  放圖片、寫說明 →（AI 或自己寫）→ 核對草稿 → 發布
 *   :edit:<slug>           直接進入核對草稿
 * 圖片在瀏覽器遮好才會離開電腦；AI 寫的內容確認後才能發布，後端也會再檢查一次。
 */

export const NEW = ':new';
export const EDIT = ':edit:';
export const isEditorTarget = (id: string) => id === NEW || id.startsWith(NEW + ':') || id.startsWith(EDIT);

const MAX_PICTURES = 12;
const MAX_NOTE = 500;
const LABELS: Record<Exclude<Source, ''>, string> = {
  author: '你寫的', image: '圖片上看到的', guess: 'AI 補的，請確認', confirmed: '已確認',
};

interface State {
  step: 'notes' | 'draft';
  notes: Notes;
  pictures: Picture[];
  draft: Draft | null;
  /** 已存在伺服器上的文章；新文章為空字串 */
  slug: string;
  revision: string;
  status: 'draft' | 'published';
  dirty: boolean;
}

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : '發生錯誤，請重試。');

async function load(target: string, signal: AbortSignal): Promise<State> {
  const notes: Notes = { problem: '', solution: '', product: '', version: '', issue: '' };
  if (target.startsWith(EDIT)) {
    const slug = target.slice(EDIT.length);
    const article = await fetchArticle(slug, signal);
    const blobs = await Promise.all(
      (article.content?.images ?? []).map((image) => fetchArticleImage(articleImagePath(slug, image.name), signal)));
    return {
      step: 'draft', notes, ...draftFromArticle(article, blobs), slug, revision: article.revision ?? '',
      status: article.status ?? 'published', dirty: false,
    };
  }
  const issueId = target.slice(NEW.length + 1);
  const issue = issueId ? await fetchIssue(issueId, signal) : null;
  return {
    step: 'notes', notes: issue ? { ...notesFromIssue(issue), issue: issueId } : notes, pictures: [], draft: null,
    slug: '', revision: '', status: 'draft', dirty: false,
  };
}

// ── 圖片 ─────────────────────────────────────────────────────────────

function Thumb({ picture, label, onClick }: { picture: Picture; label: string; onClick: () => void }) {
  const url = useObjectUrl(picture.output ?? picture.original);
  return (
    <button type="button" className="ts-shot" aria-label={label} onClick={onClick}>
      {url && <img src={url} alt="" />}
    </button>
  );
}

/** 選檔、拖放與貼上都走這裡；貼上只在沒有視窗擋住時有效 */
function AddPicture({ onFiles, paste, small, children }: {
  onFiles: (files: File[]) => void;
  paste: boolean;
  small?: boolean;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const receive = useRef(onFiles);
  receive.current = onFiles;
  useEffect(() => {
    if (!paste) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return; // 貼上文字照常處理
      e.preventDefault();
      receive.current(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [paste]);
  return (
    <>
      <button type="button" className={'ts-drop' + (small ? ' small' : '')} data-over={over}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files)); }}>
        {children}
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden data-testid="picture-input"
        onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
    </>
  );
}

function PictureCard({ picture, number, onEdit, onRemove, onCaption }: {
  picture: Picture;
  number: number;
  onEdit: () => void;
  onRemove: () => void;
  onCaption?: (text: string) => void;
}) {
  return (
    <div className="ts-pic">
      <Thumb picture={picture} label={`檢查圖 ${number}`} onClick={onEdit} />
      <div className="ts-pic-bar">
        <b>圖 {number}</b>
        <span className="ts-pill" data-tone={picture.output ? 'ok' : 'warn'}>{picture.output ? '已檢查' : '還沒檢查'}</span>
        <button type="button" className="ts-link" onClick={onEdit}>遮住／標重點</button>
        <button type="button" className="ts-link" data-tone="danger" aria-label={`移除圖 ${number}`} onClick={onRemove}>移除</button>
      </div>
      {onCaption && (
        <input className="ts-input" aria-label={`圖 ${number} 的說明`} placeholder="這張圖要看哪裡（可不填）" maxLength={200}
          value={picture.caption} onChange={(e) => onCaption(e.target.value)} />
      )}
    </div>
  );
}

// ── 第一步：放圖片、寫說明 ───────────────────────────────────────────

function NotesStep({ state, ai, change, pictures, onGenerate, onManual }: {
  state: State;
  ai: ArticleAiConfig;
  change: (notes: Partial<Notes>) => void;
  pictures: ReactNode;
  onGenerate: () => void;
  onManual: () => void;
}) {
  const id = useId();
  const { notes } = state;
  const limit = ai.max_chars ?? MAX_NOTE;
  const unchecked = state.pictures.filter((p) => !p.output).length;
  const maxImages = ai.max_images ?? MAX_PICTURES;
  const problemOf = (text: string) => {
    const sent = prepareForAi(text.trim());
    if (sent.text.length > limit || text.length > limit) return `最多 ${limit} 字，請精簡。`;
    return sent.blocked && `疑似含有${sent.blocked}，請刪除後再試。`;
  };
  const errors = { problem: problemOf(notes.problem), solution: problemOf(notes.solution) };
  const reason = unchecked ? `還有 ${unchecked} 張圖片沒檢查`
    : !notes.problem.trim() ? '請先寫發生什麼事'
    : errors.problem || errors.solution ? '請先修正上面的說明'
    : state.pictures.length > maxImages ? `一次最多給 AI ${maxImages} 張圖片`
    : ai.remaining === 0 ? '今天的 AI 次數已用完，可以自己寫'
    : '';
  const field = (key: 'problem' | 'solution', label: string, rows: number, placeholder: string) => (
    <div>
      <label className="ts-label" htmlFor={id + key}>{label}</label>
      <textarea id={id + key} className="ts-input" rows={rows} placeholder={placeholder} value={notes[key]}
        aria-invalid={!!errors[key]} aria-describedby={id + key + 'note'}
        onChange={(e) => change({ [key]: e.target.value })} />
      <div id={id + key + 'note'} className="ts-count">
        {errors[key] && <span role="alert" className="ts-warn">{errors[key]}</span>}
        <span>{notes[key].length} / {limit}</span>
      </div>
      {ai.enabled && !errors[key] && <SentText raw={notes[key]} />}
    </div>
  );
  return (
    <>
      <section className="ts-panel" data-cat="fpd">
        <h2>圖片</h2>
        <p className="ts-sub">每張都要看過一次，把病患資料遮住。沒有圖片也可以繼續。</p>
        {pictures}
      </section>
      <section className="ts-panel" data-cat="record">
        <h2>說明</h2>
        <p className="ts-sub">{notes.issue ? '已帶入回報的標題、原因與處理方式，可以修改。' : '像傳訊息一樣寫就好，不用排版。'}</p>
        {field('problem', '發生什麼事？', 2, '例如：影像傳不上 PACS，一按傳送就跳這個錯誤')}
        {field('solution', '怎麼解決的？', 3, '例如：請 PACS 管理員把我們的 AE Title 加進白名單')}
        {ai.enabled && !notes.solution.trim() && (
          <p className="ts-why"><strong className="ts-warn">沒寫解法時，AI 不會自己編一個，</strong>只會整理圖片上看得到的內容，再回頭問你。</p>
        )}
      </section>
      <div className="ts-actions">
        {ai.enabled && <button type="button" className="ts-cta" disabled={!!reason} onClick={onGenerate}>AI 幫我寫</button>}
        <button type="button" className={'ts-cta' + (ai.enabled ? ' plain' : '')} onClick={onManual}>自己寫</button>
        <span className="ts-why">
          {!ai.enabled ? '你的帳號沒有開放 AI，可以直接自己寫。'
            : reason ? <strong className="ts-warn">{reason}</strong>
            : ai.demo ? '示範模式：不會連線，草稿由固定規則整理。'
            : `遮好的圖片和上面的文字會傳送至 Google Gemini。今天還能用 ${ai.remaining ?? 0} 次。`}
        </span>
      </div>
    </>
  );
}

// ── 第二步：核對草稿 ─────────────────────────────────────────────────

function SourceTag({ source, unsure, confirm, onConfirm }: {
  source: Source;
  unsure: boolean;
  confirm: string;
  onConfirm: () => void;
}) {
  return (
    <>
      {source && <span className="ts-source" data-source={source}>{LABELS[source]}</span>}
      {unsure && <button type="button" className="ts-cta small" onClick={onConfirm}>{confirm}</button>}
    </>
  );
}

function PictureSlot({ pictures, value, label, onZoom, onPick }: {
  pictures: Picture[];
  value: string;
  label: string;
  onZoom: (id: string) => void;
  onPick: () => void;
}) {
  const index = pictures.findIndex((p) => p.id === value);
  return (
    <div className="ts-slot">
      {index >= 0 && <Thumb picture={pictures[index]} label={`放大圖 ${index + 1}`} onClick={() => onZoom(value)} />}
      <button type="button" className={index >= 0 ? 'ts-link' : 'ts-drop small'} onClick={onPick}
        aria-label={`${label}：${index >= 0 ? '換一張圖' : '配一張圖'}`}>
        {index >= 0 ? '換一張圖' : '＋ 配一張圖'}
      </button>
    </div>
  );
}

function DraftStepView({ draft, pictures, update, slot, gallery }: {
  draft: Draft;
  pictures: Picture[];
  update: (change: Partial<Draft>) => void;
  slot: (value: string, label: string, onChange: (id: string) => void) => ReactNode;
  gallery: ReactNode;
}) {
  const id = useId();
  const patch = <T extends { id: string }>(list: T[], item: T, change: Partial<T>) =>
    list.map((x) => (x.id === item.id ? { ...x, ...change } : x));
  const confirmed = { source: 'confirmed' as const, unsure: false };
  const setStep = (step: DraftStep, change: Partial<DraftStep>) => update({ steps: patch(draft.steps, step, change) });
  const move = (index: number) => {
    const steps = [...draft.steps];
    steps.splice(index - 1, 0, ...steps.splice(index, 1));
    update({ steps });
  };
  const answer = (index: number, option: string) => update({
    questions: draft.questions.filter((_, i) => i !== index),
    ...(option ? { steps: [...draft.steps, { ...emptyStep(), title: option, source: 'author' }] } : {}),
  });

  return (
    <div>
      <section id="ts-title" className="ts-panel" data-cat="pacs">
        <label className="ts-label" htmlFor={id + 't'}>標題</label>
        <input id={id + 't'} className="ts-input strong" maxLength={200} placeholder="看得到的狀況，例如：PACS 拒絕連線"
          value={draft.title} onChange={(e) => update({ title: e.target.value })} />
        {draft.body !== null ? (
          <>
            <label className="ts-label" htmlFor={id + 'b'}>內文（Markdown）</label>
            <textarea id={id + 'b'} className="ts-input mono" rows={22} value={draft.body} onChange={(e) => update({ body: e.target.value })} />
          </>
        ) : (
          <>
            <label className="ts-label" htmlFor={id + 's'}>症狀</label>
            <textarea id={id + 's'} className="ts-input" rows={2} placeholder="在哪個畫面、做什麼動作時發生"
              value={draft.symptoms} onChange={(e) => update({ symptoms: e.target.value })} />
            {draft.textWarnings.length > 0 && (
              <div id="ts-words" className="ts-ask" role="status">
                <span>文字裡可能有<strong>{draft.textWarnings.join('、')}</strong>，請改成「PACS 的 IP」這類說法。</span>
                <button type="button" className="ts-cta small" onClick={() => update({ textWarnings: [] })}>改好了，或沒有問題</button>
              </div>
            )}
            {draft.errors.map((item, i) => (
              <div key={item.id} id={item.id} className="ts-error">
                <div>
                  <label className="ts-label" htmlFor={id + item.id}>錯誤訊息{draft.errors.length > 1 ? ` ${i + 1}` : ''}</label>
                  <textarea id={id + item.id} className="ts-input code" rows={3} spellCheck={false} value={item.text}
                    onChange={(e) => update({ errors: patch(draft.errors, item, { text: e.target.value }) })} />
                  <div className="ts-row">
                    <SourceTag {...item} confirm="和圖片一樣" onConfirm={() => update({ errors: patch(draft.errors, item, confirmed) })} />
                    <button type="button" className="ts-link" data-tone="danger"
                      onClick={() => update({ errors: draft.errors.filter((x) => x.id !== item.id) })}>刪除</button>
                  </div>
                </div>
                {slot(item.picture, '錯誤訊息', (picture) => update({ errors: patch(draft.errors, item, { picture }) }))}
              </div>
            ))}
            {draft.causes.map((item, i) => (
              <div key={item.id} id={item.id}>
                <label className="ts-label" htmlFor={id + item.id}>原因{draft.causes.length > 1 ? ` ${i + 1}` : ''}</label>
                <textarea id={id + item.id} className="ts-input" rows={2} value={item.text}
                  onChange={(e) => update({ causes: patch(draft.causes, item, { text: e.target.value }) })} />
                <div className="ts-row">
                  <SourceTag {...item} confirm="確認沒錯" onConfirm={() => update({ causes: patch(draft.causes, item, confirmed) })} />
                  <button type="button" className="ts-link" data-tone="danger"
                    onClick={() => update({ causes: draft.causes.filter((x) => x.id !== item.id) })}>刪除</button>
                </div>
              </div>
            ))}
            <div className="ts-row mt-3">
              {draft.errors.length < 4 && <button type="button" className="ts-link"
                onClick={() => update({ errors: [...draft.errors, { id: newId(), text: '', picture: '', source: '', unsure: false }] })}>＋ 錯誤訊息</button>}
              {draft.causes.length < 6 && <button type="button" className="ts-link"
                onClick={() => update({ causes: [...draft.causes, { id: newId(), text: '', source: '', unsure: false }] })}>＋ 原因</button>}
            </div>
          </>
        )}
      </section>

      {draft.body === null && (
        <section id="ts-steps" className="ts-panel" data-cat="exam">
          <h2>解決步驟</h2>
          {draft.questions.map((q, i) => (
            <div key={q.question} id="ts-questions" className="ts-ask">
              <strong>{q.question}</strong>
              <div className="ts-row">
                {q.options.map((option) => (
                  <button key={option} type="button" className="ts-cta small plain" onClick={() => answer(i, option)}>{option}</button>
                ))}
                <button type="button" className="ts-link" onClick={() => answer(i, '')}>不用補</button>
              </div>
            </div>
          ))}
          <ol>
            {draft.steps.map((step, i) => (
              <li key={step.id} id={step.id} className="ts-step">
                <span className="ts-number" aria-hidden="true">{i + 1}</span>
                <div>
                  <input className="ts-input strong" aria-label={`步驟 ${i + 1} 標題`} placeholder="這一步要做什麼" maxLength={200}
                    value={step.title} onChange={(e) => setStep(step, { title: e.target.value })} />
                  <textarea className="ts-input" rows={2} aria-label={`步驟 ${i + 1} 作法`} placeholder="在哪裡、按什麼、填什麼"
                    value={step.action} onChange={(e) => setStep(step, { action: e.target.value })} />
                  <input className="ts-input" aria-label={`步驟 ${i + 1} 完成後會看到`} placeholder="完成後會看到什麼（可不填）"
                    value={step.expected} onChange={(e) => setStep(step, { expected: e.target.value })} />
                  <div className="ts-row">
                    <SourceTag {...step} confirm="確認沒錯" onConfirm={() => setStep(step, confirmed)} />
                    {i > 0 && <button type="button" className="ts-link" aria-label={`步驟 ${i + 1} 上移`} onClick={() => move(i)}>上移</button>}
                    <button type="button" className="ts-link" data-tone="danger" aria-label={`刪除步驟 ${i + 1}`}
                      onClick={() => update({ steps: draft.steps.filter((x) => x.id !== step.id) })}>刪除</button>
                  </div>
                </div>
                {slot(step.picture, `步驟 ${i + 1}`, (picture) => setStep(step, { picture }))}
              </li>
            ))}
          </ol>
          {draft.steps.length < 20 && (
            <button type="button" className="ts-cta small plain mt-2" onClick={() => update({ steps: [...draft.steps, emptyStep()] })}>＋ 加一個步驟</button>
          )}
        </section>
      )}
      {draft.body === null && (
        <section className="ts-panel" data-cat="fpd">
          <h2>圖片</h2>
          <p className="ts-sub">{pictures.length ? '沒有放進步驟的圖片，會列在文章最後。' : '加入圖片後，再放到對應的步驟。'}</p>
          {gallery}
        </section>
      )}
    </div>
  );
}

function ArticleFields({ draft, update }: { draft: Draft; update: (change: Partial<Draft>) => void }) {
  const id = useId();
  const field = (key: 'version' | 'verified_at' | 'config_keys' | 'tags' | 'product' | 'category') => ({
    id: id + key, className: 'ts-input', value: draft[key],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => update({ [key]: e.target.value }),
  });
  const products = Object.values(softwareStyle).map((s) => s.label);
  return (
    <section className="ts-panel" data-cat="system">
      <h2>文章資料</h2>
      <div className="ts-fields">
        <label htmlFor={id + 'category'}>分類</label>
        <select {...field('category')}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          {!CATEGORIES.some((c) => c.value === draft.category) && <option value={draft.category}>{categoryOf(draft.category).label}</option>}
        </select>
        <label htmlFor={id + 'product'}>適用產品</label>
        <select {...field('product')}>
          <option value="">未註明</option>
          {products.map((name) => <option key={name}>{name}</option>)}
          {draft.product && !products.includes(draft.product) && <option>{draft.product}</option>}
        </select>
        <label htmlFor={id + 'version'}>版本</label>
        <input {...field('version')} maxLength={100} placeholder="例如 1.8.4" />
        <label htmlFor={id + 'verified_at'}>驗證日期</label>
        <input {...field('verified_at')} type="date" />
        <label htmlFor={id + 'tags'}>搜尋用詞</label>
        <textarea {...field('tags')} rows={2} placeholder="用頓號分開，例如：連線被拒、傳不上" />
        <label htmlFor={id + 'config_keys'}>相關設定</label>
        <textarea {...field('config_keys')} rows={2} placeholder="設定名稱，用頓號分開" />
      </div>
    </section>
  );
}

// ── 主體 ─────────────────────────────────────────────────────────────

/** 換 target 時請給不同的 key，讓每篇文章各自從頭載入。 */
export default function ArticleEditor({ target }: { target: string }) {
  const [state, setState, keepUnsaved] = useUnsaved<State>(target);
  const [ai, setAi] = useState<ArticleAiConfig | null>(null);
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'' | 'ai' | 'draft' | 'published'>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [masking, setMasking] = useState('');
  const [zoomed, setZoomed] = useState('');
  const [choosing, setChoosing] = useState<{ value: string; pick: (id: string) => void } | null>(null);
  const request = useRef<AbortController | null>(null);
  const finished = useRef(false);

  const loaded = !!state;
  useEffect(() => {
    if (loaded) return;
    const controller = new AbortController();
    setFailed('');
    load(target, controller.signal)
      .then((next) => { if (!controller.signal.aborted) setState(next); })
      .catch((e) => { if (!controller.signal.aborted) setFailed(message(e)); });
    return () => controller.abort();
  }, [target, loaded, attempt, setState]);

  useEffect(() => {
    const controller = new AbortController();
    // 讀不到設定時當成沒有開放，不影響自己寫
    fetchArticleAiConfig(controller.signal).then(setAi)
      .catch(() => { if (!controller.signal.aborted) setAi({ enabled: false }); });
    return () => controller.abort();
  }, []);

  const dirty = !!state?.dirty;
  // 換到其他頁再回來可以接著寫；已經存好的不留，下次從伺服器讀最新的內容
  useLayoutEffect(() => { keepUnsaved(dirty && !finished.current ? state : null); });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => () => request.current?.abort(), []);

  if (failed) return <div className="cfg-frame cfg-body"><ErrorState message={failed} onRetry={() => setAttempt((n) => n + 1)} /></div>;
  if (!state || !ai) return <div className="cfg-frame cfg-body"><LoadingState /></div>;

  const { pictures, draft, notes } = state;
  const change = (next: Partial<State>) => {
    setNotice('');
    setState((now) => now && { ...now, ...next, dirty: true });
  };
  const updateDraft = (next: Partial<Draft>) => {
    setNotice('');
    setState((now) => now?.draft ? { ...now, draft: { ...now.draft, ...next }, dirty: true } : now);
  };
  const updatePicture = (id: string, next: Partial<Picture>) => {
    setNotice('');
    setState((now) => now && { ...now, pictures: now.pictures.map((p) => (p.id === id ? { ...p, ...next } : p)), dirty: true });
  };

  const addPictures = async (files: File[]) => {
    setError('');
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (files.length && !images.length) return setError('只能加入圖片。');
    if (pictures.length + images.length > MAX_PICTURES) return setError(`每篇最多 ${MAX_PICTURES} 張圖片。`);
    const added: Picture[] = [];
    try {
      for (const file of images) {
        await checkPicture(file);
        added.push(newPicture(file));
      }
    } catch (e) {
      setError(message(e));
    }
    if (!added.length) return;
    setNotice('');
    setState((now) => now && { ...now, pictures: [...now.pictures, ...added], dirty: true });
    if (added.length === 1) setMasking(added[0].id);
  };
  const removePicture = (id: string) => {
    change({
      pictures: pictures.filter((p) => p.id !== id),
      draft: draft && {
        ...draft,
        errors: draft.errors.map((e) => (e.picture === id ? { ...e, picture: '' } : e)),
        steps: draft.steps.map((s) => (s.picture === id ? { ...s, picture: '' } : s)),
      },
    });
  };
  const finishMask = (id: string, output: Blob, marks: Mark[]) => {
    updatePicture(id, { output, marks, name: newPictureName(), saved: false, warning: '' });
    setMasking('');
  };

  const overwrite = () => !draft || window.confirm('會取代目前草稿的文字，要繼續嗎？');
  const generate = async () => {
    if (!overwrite()) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy('ai');
    setError('');
    try {
      const images = await Promise.all(pictures.map((p) => toBase64(p.output!)));
      const reply = await createArticleAiDraft({
        problem: prepareForAi(notes.problem.trim()).text, solution: prepareForAi(notes.solution.trim()).text,
        product: '', version: '', images,
      }, controller.signal);
      if (controller.signal.aborted) return;
      change({ step: 'draft', ...draftFromAi(reply, notes, pictures) });
      setAi((now) => now && { ...now, remaining: Math.max(0, (now.remaining ?? 1) - 1) });
      document.querySelector('main')?.scrollTo?.(0, 0);
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e));
    } finally {
      if (request.current === controller) setBusy('');
    }
  };
  const writeManually = () => change({ step: 'draft', draft: draft ?? manualDraft(notes) });
  const discard = () => {
    if (!window.confirm('放棄還沒儲存的內容？')) return;
    finished.current = true;
    keepUnsaved(null);
    navigate('troubleshooting', state.slug || null, true);
  };

  const save = async (status: 'draft' | 'published') => {
    if (!draft) return;
    setError('');
    if (pictures.some((p) => !p.output)) return setError('還有圖片沒檢查，檢查後才能儲存。');
    setBusy(status);
    try {
      const added = pictures.filter((p) => !p.saved).map((p) => ({ name: p.name, blob: p.output! }));
      const result = await saveArticle(state.slug, draftToInput(draft, pictures, status, state.revision), added);
      if (status === 'published') {
        finished.current = true;
        keepUnsaved(null);
        return navigate('troubleshooting', result.slug, true);
      }
      setState((now) => now && {
        ...now, ...result, status, dirty: false, pictures: now.pictures.map((p) => ({ ...p, saved: true })),
      });
      setNotice('已存成草稿。');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  };

  const maskingIndex = pictures.findIndex((p) => p.id === masking);
  const zoomedPicture = pictures.find((p) => p.id === zoomed);
  const noDialog = !masking && !zoomed && !choosing;
  const gallery = (captions: boolean) => (
    <div className="ts-pics">
      {pictures.map((p, i) => (
        <div key={p.id} id={p.id}>
          <PictureCard picture={p} number={i + 1} onEdit={() => setMasking(p.id)} onRemove={() => removePicture(p.id)}
            onCaption={captions ? (caption) => updatePicture(p.id, { caption }) : undefined} />
          {p.warning && (
            <div className="ts-ask" role="status">
              <span>AI 認為這張圖可能還看得到<strong>{p.warning}</strong>。</span>
              <div className="ts-row">
                <button type="button" className="ts-cta small" onClick={() => setMasking(p.id)}>去遮住</button>
                <button type="button" className="ts-link" onClick={() => updatePicture(p.id, { warning: '' })}>看過了，沒有</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {pictures.length < MAX_PICTURES && (
        <AddPicture onFiles={addPictures} paste={noDialog && !busy}>
          <ConfigIcon name="image" />
          拖進來、貼上截圖，<br />或點這裡選圖片
        </AddPicture>
      )}
    </div>
  );

  const left = draft ? todos(draft, pictures) : [];
  const published = state.status === 'published' && !!state.slug;
  const editing = !!state.slug;
  const reviewing = state.step === 'draft' && draft;
  return (
    <>
      <ArticleHeader name={editing ? '編輯文章' : reviewing ? '核對草稿' : '新增文章'} color={reviewing ? categoryOf(draft.category).color : 'record'}
        icon={reviewing ? categoryOf(draft.category).icon : 'record'}
        note={reviewing ? '每一段都可以改，確認後才會發布' : '放截圖、寫兩句話，其他交給 AI 整理'}>
        {!editing && (
          <ol className="ts-progress">
            {['放圖片、寫說明', '核對草稿', '發布'].map((name, i) => (
              <li key={name} aria-current={i === (reviewing ? 1 : 0) ? 'step' : undefined}><b>{i + 1}</b>{name}</li>
            ))}
          </ol>
        )}
      </ArticleHeader>
      <div className="cfg-frame cfg-body">
        {error && <div role="alert" className="ts-alert">{error}</div>}
        {busy === 'ai' ? (
          <div className="ts-loading" role="status">
            <ConfigIcon name="fix.run" color="fpd" />
            正在看圖、整理步驟…
            <button type="button" className="ts-link" onClick={() => { request.current?.abort(); setBusy(''); }}>取消</button>
          </div>
        ) : !reviewing ? (
          <NotesStep state={state} ai={ai} change={(next) => change({ notes: { ...notes, ...next } })} pictures={gallery(false)}
            onGenerate={generate} onManual={writeManually} />
        ) : (
          <div className="ts-split">
            <DraftStepView draft={draft} pictures={pictures} update={updateDraft} gallery={gallery(true)}
              slot={(value, label, pick) => (
                <PictureSlot pictures={pictures} value={value} label={label} onZoom={setZoomed}
                  onPick={() => setChoosing({ value, pick })} />
              )} />
            <aside className="ts-side">
              <section className="ts-panel" data-cat={left.length ? 'generator' : 'exam'}>
                <h2>{left.length ? `發布前還有 ${left.length} 件事` : published ? '可以更新了' : '可以發布了'}</h2>
                <ul className="ts-todo">
                  {left.map(({ text, at }) => (
                    <li key={text}>
                      <button type="button" onClick={() => document.getElementById(at)?.scrollIntoView?.({ block: 'center' })}>{text}</button>
                    </li>
                  ))}
                </ul>
                <div className="ts-actions">
                  <button type="button" className="ts-cta" disabled={!!left.length || !!busy} onClick={() => save('published')}>
                    {busy === 'published' ? '儲存中…' : published ? '更新文章' : '發布'}
                  </button>
                  <button type="button" className="ts-cta small plain" disabled={!!busy}
                    onClick={() => {
                      if (!published || window.confirm('改成草稿後，一般使用者會看不到這篇文章。要繼續嗎？')) save('draft');
                    }}>
                    {busy === 'draft' ? '儲存中…' : published ? '改成草稿' : '存成草稿'}
                  </button>
                </div>
                <p role="status" className="ts-why mt-2.5">{notice || (published ? '更新後所有人都會看到新內容。' : '草稿只有開發者和管理員看得到。')}</p>
                <div className="ts-row">
                  {!editing && <button type="button" className="ts-link" onClick={() => change({ step: 'notes' })}>← 回上一步</button>}
                  {dirty && <button type="button" className="ts-link" data-tone="danger" onClick={discard}>放棄{editing ? '修改' : ''}</button>}
                </div>
              </section>
              <ArticleFields draft={draft} update={updateDraft} />
            </aside>
          </div>
        )}
      </div>

      {maskingIndex >= 0 && (
        <ImageMasker key={masking} title={`檢查圖 ${maskingIndex + 1}`} original={pictures[maskingIndex].original}
          marks={pictures[maskingIndex].marks} onClose={() => setMasking('')}
          onDone={(output, marks) => finishMask(masking, output, marks)} />
      )}
      {zoomedPicture && (
        <Dialog wide title={`圖 ${pictures.indexOf(zoomedPicture) + 1}`} onClose={() => setZoomed('')}
          footer={<DialogButton onClick={() => setZoomed('')}>關閉</DialogButton>}>
          <ZoomedPicture picture={zoomedPicture} />
        </Dialog>
      )}
      {choosing && (
        <Dialog title="選一張圖片" onClose={() => setChoosing(null)} footer={
          <>
            {choosing.value && <DialogButton onClick={() => { choosing.pick(''); setChoosing(null); }}>不放圖片</DialogButton>}
            <DialogButton onClick={() => setChoosing(null)}>取消</DialogButton>
          </>
        }>
          <div className="ts-choose">
            {pictures.map((p, i) => (
              <div key={p.id} data-chosen={p.id === choosing.value}>
                <Thumb picture={p} label={`選擇圖 ${i + 1}`} onClick={() => { choosing.pick(p.id); setChoosing(null); }} />
                圖 {i + 1}
              </div>
            ))}
            {!pictures.length && <p className="m-0 text-sm text-text-sec">還沒有圖片，請先在下方的「圖片」加入。</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}

function ZoomedPicture({ picture }: { picture: Picture }) {
  const url = useObjectUrl(picture.output ?? picture.original);
  return url ? <img src={url} alt={picture.caption || '文章圖片'} className="w-full rounded-[8px]" /> : null;
}
