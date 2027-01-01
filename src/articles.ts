/** 故障排除文章的分類、搜尋，以及編輯中的草稿。 */
import type {
  ArticleAiDraft, ArticleBasis, ArticleContent, ArticleFull, ArticleInput, ArticleListItem, Issue,
} from './api';
import type { Mark } from './articleImage';
import { relatedTerms } from './search';
import { softwareOf } from './tokens';

// ── 分類 ─────────────────────────────────────────────────────────────

export interface ArticleCategory {
  /** 存在文章裡的值，和後端 article_content.CATEGORIES 一致 */
  value: string;
  label: string;
  icon: string;
  /** 顏色沿用設定指引的分類色（ConfigIcon.css） */
  color: string;
}

export const CATEGORIES: readonly ArticleCategory[] = [
  { value: 'PACS/HIS', label: 'PACS／HIS', icon: 'fix.pacs', color: 'pacs' },
  { value: 'Network', label: '網路', icon: 'fix.network', color: 'fpd' },
  { value: 'Hardware', label: '硬體', icon: 'fix.hardware', color: 'record' },
  { value: 'Imaging', label: '影像', icon: 'image', color: 'image' },
  { value: 'Configuration', label: '設定', icon: 'system', color: 'system' },
  { value: 'Database', label: '資料庫', icon: 'system.database', color: 'exam' },
  { value: 'Integration', label: '系統整合', icon: 'his.connect', color: 'his' },
  { value: 'Security', label: '帳號與安全', icon: 'fix.security', color: 'generator' },
];

/** 舊文章可能有清單以外的分類，照原文顯示。 */
export function categoryOf(raw?: string | null): ArticleCategory {
  const value = String(raw ?? '');
  return CATEGORIES.find((c) => c.value.toLowerCase() === value.toLowerCase())
    ?? { value, label: value || '未分類', icon: 'unsorted', color: 'unsorted' };
}

// ── 搜尋 ─────────────────────────────────────────────────────────────

/** 找出符合的文章。貼上整段錯誤訊息時，內容不必完全相同，以相同的代碼多寡排序。 */
export function findArticles(articles: ArticleListItem[], text: string): ArticleListItem[] {
  const query = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!query) return articles;
  const pool = articles.map((article) => ({
    article,
    words: [
      article.title, article.category, categoryOf(article.category).label, article.slug, article.snippet,
      article.search_text ?? '', ...article.tags, ...article.related_config_keys,
    ].join(' ').toLowerCase().replace(/\s+/g, ' '),
  }));
  const terms = relatedTerms(query);
  const exact = pool.filter(({ words }) => terms.some((term) => words.includes(term)));
  if (exact.length) return exact.map(({ article }) => article);

  const codes = [...new Set(query.match(/[a-z][a-z0-9_]{4,}/g) ?? [])];
  if (codes.length < 2) return [];
  return pool
    .map(({ article, words }) => ({ article, hits: codes.filter((code) => words.includes(code)).length }))
    .filter(({ hits }) => hits * 2 >= codes.length)
    .sort((a, b) => b.hits - a.hits)
    .map(({ article }) => article);
}

// ── 還沒寫成文章的回報 ───────────────────────────────────────────────

const RECENT_DAYS = 90;
const MAX_SUGGESTED = 10;

/** 近期已解決、有寫處理方式，而且還沒有文章的回報。 */
export function issuesToWrite(issues: Issue[], articles: ArticleListItem[], now = Date.now()): Issue[] {
  const written = new Set(articles.map((a) => a.source_issue).filter(Boolean));
  return issues
    .filter((i) => i.status === 'resolved' && i.resolution?.trim() && !written.has(i.id)
      && now - Date.parse(i.updated_at) < RECENT_DAYS * 86_400_000)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, MAX_SUGGESTED);
}

/** 只帶入標題、原因與處理方式。現場描述、回報者、留言與附件可能有客戶資料，不帶入。 */
export const notesFromIssue = (issue: Issue) => ({
  problem: issue.title.trim(),
  solution: [issue.cause, issue.resolution].map((t) => t?.trim()).filter(Boolean).join('\n'),
  product: softwareOf(issue.software ?? '')?.label ?? '',
  version: issue.fixed_version || issue.affected_version || '',
});

// ── 編輯中的草稿 ─────────────────────────────────────────────────────

export interface Picture {
  id: string;
  /** 只留在瀏覽器，不會上傳 */
  original: Blob;
  marks: Mark[];
  /** 遮住個資並重新編碼後的圖片；還沒檢查時為 null */
  output: Blob | null;
  name: string;
  /** 伺服器上已經有這張圖 */
  saved: boolean;
  caption: string;
  warning: string;
}

/** 這一段是誰寫的；'' 為自己寫的新內容，不標示。 */
export type Source = ArticleBasis | 'confirmed' | '';

interface Reviewed {
  source: Source;
  /** AI 寫的、還沒確認；全部確認後才能發布 */
  unsure: boolean;
}

export interface DraftError extends Reviewed { id: string; text: string; picture: string }
export interface DraftCause extends Reviewed { id: string; text: string }
export interface DraftStep extends Reviewed {
  id: string;
  title: string;
  action: string;
  expected: string;
  /** Picture.id；'' 為沒有圖 */
  picture: string;
}

export interface Draft {
  title: string;
  category: string;
  product: string;
  version: string;
  verified_at: string;
  tags: string;
  config_keys: string;
  source_issue: string;
  symptoms: string;
  errors: DraftError[];
  causes: DraftCause[];
  steps: DraftStep[];
  questions: { question: string; options: string[] }[];
  textWarnings: string[];
  /** Markdown 寫的舊文章；null 為圖文步驟 */
  body: string | null;
}

let counter = 0;
export const newId = () => `${Date.now().toString(36)}-${++counter}`;

export const newPictureName = () =>
  'img-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('') + '.jpg';

export const newPicture = (file: Blob): Picture =>
  ({ id: newId(), original: file, marks: [], output: null, name: '', saved: false, caption: '', warning: '' });

export const emptyStep = (): DraftStep =>
  ({ id: newId(), title: '', action: '', expected: '', picture: '', source: '', unsure: false });

const split = (text: string) => [...new Set(text.split(/[、,，;；\n]/).map((t) => t.trim()).filter(Boolean))];

export interface Notes { problem: string; solution: string; product: string; version: string; issue: string }

const blank = (notes: Notes): Draft => ({
  title: '', category: CATEGORIES[0].value, product: notes.product, version: notes.version, verified_at: '',
  tags: '', config_keys: '', source_issue: notes.issue, symptoms: '', errors: [], causes: [], steps: [],
  questions: [], textWarnings: [], body: null,
});

/** 不用 AI：把已經寫的兩段文字帶進編輯畫面。 */
export const manualDraft = (notes: Notes): Draft => ({
  ...blank(notes),
  symptoms: notes.problem.trim(),
  steps: [{ ...emptyStep(), action: notes.solution.trim() }],
});

/** AI 的草稿。錯誤訊息一律要對照圖片確認，AI 補的段落也要確認。 */
export function draftFromAi(ai: ArticleAiDraft, notes: Notes, pictures: Picture[]): { draft: Draft; pictures: Picture[] } {
  const picture = (number: number) => pictures[number - 1]?.id ?? '';
  const reviewed = (basis: ArticleBasis): Reviewed => ({ source: basis, unsure: basis === 'guess' });
  return {
    draft: {
      ...blank(notes),
      title: ai.title, category: ai.category, symptoms: ai.symptoms, tags: ai.tags.join('、'),
      config_keys: ai.config_keys.join('、'),
      errors: ai.errors.map((e) => ({ id: newId(), text: e.text, picture: picture(e.image), source: 'image', unsure: true })),
      causes: ai.causes.map((c) => ({ id: newId(), text: c.text, ...reviewed(c.basis) })),
      steps: ai.steps.map((s) => ({
        id: newId(), title: s.title, action: s.action, expected: s.expected, picture: picture(s.image), ...reviewed(s.basis),
      })),
      questions: ai.questions,
      textWarnings: ai.text_privacy,
    },
    pictures: pictures.map((p, i) => ({
      ...p,
      caption: p.caption || ai.captions[i] || '',
      warning: [...new Set(ai.privacy.filter((x) => x.image === i + 1).map((x) => x.kind))].join('、'),
    })),
  };
}

/** 打開已經存在的文章。blobs 依 content.images 的順序。 */
export function draftFromArticle(article: ArticleFull, blobs: Blob[]): { draft: Draft; pictures: Picture[] } {
  const content = article.content;
  const pictures: Picture[] = (content?.images ?? []).map((image, i) => ({
    id: newId(), original: blobs[i], marks: [], output: blobs[i], name: image.name, saved: true,
    caption: image.caption, warning: image.warning ?? '',
  }));
  const picture = (name: string) => pictures.find((p) => p.name === name)?.id ?? '';
  const reviewed = (unsure: boolean | undefined, source: Source): Reviewed =>
    ({ source: unsure ? source : '', unsure: !!unsure });
  return {
    pictures,
    draft: {
      title: article.title, category: article.category, product: article.product ?? '', version: article.version ?? '',
      verified_at: article.verified_at ?? '', tags: article.tags.join('、'),
      config_keys: article.related_config_keys.join('、'), source_issue: article.source_issue ?? '',
      symptoms: content?.symptoms ?? '',
      errors: (content?.errors ?? []).map((e) => ({ id: newId(), text: e.text, picture: picture(e.image), ...reviewed(e.unsure, 'image') })),
      causes: (content?.causes ?? []).map((c) => ({ id: newId(), text: c.text, ...reviewed(c.unsure, 'guess') })),
      steps: (content?.steps ?? []).map((s) => ({
        id: newId(), title: s.title, action: s.action, expected: s.expected, picture: picture(s.image), ...reviewed(s.unsure, 'guess'),
      })),
      questions: [], textWarnings: [], body: content ? null : article.raw_body.trim(),
    },
  };
}

export function draftToInput(draft: Draft, pictures: Picture[], status: 'draft' | 'published', revision: string): ArticleInput {
  const name = (id: string) => pictures.find((p) => p.id === id)?.name ?? '';
  const content: ArticleContent = {
    symptoms: draft.symptoms,
    errors: draft.errors.map((e) => ({ text: e.text, image: name(e.picture), unsure: e.unsure })),
    causes: draft.causes.map((c) => ({ text: c.text, unsure: c.unsure })),
    steps: draft.steps.map((s) => ({
      title: s.title, action: s.action, expected: s.expected, image: name(s.picture), unsure: s.unsure,
    })),
    images: pictures.map((p) => ({ name: p.name, caption: p.caption, warning: p.warning })),
  };
  return {
    title: draft.title.trim(), category: draft.category, tags: split(draft.tags),
    related_config_keys: split(draft.config_keys), product: draft.product, version: draft.version.trim(),
    verified_at: draft.verified_at, source_issue: draft.source_issue, status,
    ...(draft.body === null ? { content } : { body: draft.body }),
    ...(revision ? { revision } : {}),
  };
}

/** 發布前還要處理的事；at 是畫面上對應位置的元素 id */
export function todos(draft: Draft, pictures: Picture[]): { text: string; at: string }[] {
  const list: { text: string; at: string }[] = [];
  const add = (text: string, at: string) => list.push({ text, at });
  if (!draft.title.trim()) add('填寫標題', 'ts-title');
  if (draft.body !== null) {
    if (!draft.body.trim()) add('填寫內文', 'ts-title');
    return list;
  }
  pictures.forEach((p, i) => {
    if (!p.output) add(`檢查圖 ${i + 1}`, p.id);
    else if (p.warning) add(`圖 ${i + 1} 可能還看得到：${p.warning}`, p.id);
  });
  if (draft.textWarnings.length) add(`文字裡可能有：${draft.textWarnings.join('、')}`, 'ts-words');
  const wrong = draft.errors.find((e) => e.unsure);
  if (wrong) add('對照圖片，確認錯誤訊息一字不差', wrong.id);
  const cause = draft.causes.find((c) => c.unsure);
  if (cause) add('確認 AI 補的原因', cause.id);
  draft.questions.forEach((q) => add(q.question, 'ts-questions'));
  draft.steps.forEach((s, i) => { if (s.unsure) add(`確認或刪掉 AI 補的步驟 ${i + 1}`, s.id); });
  if (!draft.steps.some((s) => s.title.trim() || s.action.trim())) add('至少寫一個步驟', 'ts-steps');
  return list;
}
