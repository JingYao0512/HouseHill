import { useEffect, useId, useRef, useState } from 'react';
import {
  ApiError, fetchRequirement, findSimilarRequirements,
  type AiAnswer, type AiDraftResponse, type Requirement, type SimilarRequirement,
} from '../api';
import { regionOf, reqmtStatusOf, softwareOf } from '../tokens';
import { MAX_CONTENT, MAX_TITLE, charCount, type FormState } from '../requirementForm';
import { prepareForAi } from '../requirementPrivacy';
import { FieldError, INPUT_CLS } from './RequirementFields';

const NOTE_BOX = 'text-xs rounded-[8px] px-3 py-2 border whitespace-pre-wrap break-words';

/** 遮罩後的文字與原文不同時，顯示實際會傳送的內容讓使用者檢查 */
export function SentText({ raw }: { raw: string }) {
  const { text } = prepareForAi(raw.trim());
  if (text === raw.trim()) return null; // 沒有遮罩，或過長而不會傳送
  return (
    <div className={`${NOTE_BOX} bg-accent-bg border-accent-border`}>
      <strong className="block mb-1">實際傳送文字（已遮罩聯絡方式與客戶名稱）</strong>
      {text}
    </div>
  );
}

/** 原文不能傳送的原因；可以傳送時回空字串 */
export function sourceProblem(source: string, max: number): string {
  const { text, blocked } = prepareForAi(source.trim());
  if (!text) return '請先輸入想改善的內容。';
  const count = Math.max(charCount(source), charCount(text));
  if (count > max) return `描述最多 ${max} 字，目前 ${count} 字，請精簡後再試。`;
  return blocked && `內容疑似含有${blocked}，請刪除後再試。`;
}

export function AiInputStep({ source, max, demo, showErrors, onChange, inputRef }: {
  source: string;
  max: number;
  demo: boolean;
  showErrors: boolean;
  onChange: (value: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement>;
}) {
  const id = useId();
  useEffect(() => inputRef.current?.focus(), [inputRef]);
  const problem = sourceProblem(source, max);
  // 空白只在按下按鈕後提示；超長與敏感內容輸入時就提示
  const visible = problem && (showErrors || source.trim()) ? problem : '';
  return (
    <>
      <div>
        <label htmlFor={id} className="block text-sm font-bold text-text mb-1.5">告訴我，你希望改善什麼？</label>
        <textarea
          id={id} ref={inputRef} value={source} rows={5}
          className={INPUT_CLS} style={{ resize: 'vertical' }}
          placeholder="例如：台灣 Vet 客戶希望一次匯出多張 DICOM"
          aria-invalid={!!visible} aria-describedby={`${id}-count ${id}-notice ${id}-error`}
          onChange={(e) => onChange(e.target.value)}
        />
        <div id={`${id}-count`} className="text-[11px] text-text-muted text-right">
          {charCount(source)} / {max} 字
        </div>
        {visible && <FieldError id={`${id}-error`}>{visible}</FieldError>}
      </div>
      <SentText raw={source} />
      <p id={`${id}-notice`} className="text-xs text-text-sec m-0">
        {demo
          ? '示範模式：尚未連接 Google Gemini，草稿由固定規則整理，文字不會傳送到外部。'
          : '整理後的文字將傳送至 Google Gemini，請先移除個資、客戶名稱及機密內容。'}
        自動遮罩無法辨識所有個資，請勿輸入病患資料或診斷。
      </p>
    </>
  );
}

const OTHER = '其他';
const UNSURE = '尚不清楚';

/** 組成要送出的回答；不清楚或沒填的題目略過 */
function composeAnswer(choice: string, detail: string): string {
  const text = detail.trim();
  if (!choice || choice === OTHER || choice === UNSURE) return text;
  return text ? `${choice}：${text}` : choice;
}

export function AiQuestionStep({ response, onInput, onAnswers }: {
  response: AiDraftResponse;
  /** 使用者改了答案：正在處理的舊請求應作廢 */
  onInput: () => void;
  /** 可送出的回答（已遮罩）；problem 有值時不可送出 */
  onAnswers: (answers: AiAnswer[], problem: string) => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [replies, setReplies] = useState(() => response.questions.map(() => ({ choice: '', detail: '' })));
  useEffect(() => heading.current?.focus(), []);

  const composed = replies.map((r) => composeAnswer(r.choice, r.detail));
  const problems = composed.map((answer) => {
    if (!answer) return '';
    const { text, blocked } = prepareForAi(answer);
    const count = Math.max(charCount(answer), charCount(text));
    if (count > 200) return `回答最多 200 字，目前 ${count} 字，請精簡。`;
    return blocked && `回答疑似含有${blocked}，請刪除後再試。`;
  });
  useEffect(() => {
    const answers = response.questions
      .map((q, i) => ({ question: q.question, answer: prepareForAi(composed[i]).text }))
      .filter((a) => a.answer);
    onAnswers(answers, problems.find(Boolean) ?? (answers.length ? '' : '請至少回答一題，或選擇「略過，看草稿」。'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replies]);

  const update = (index: number, change: Partial<(typeof replies)[number]>) => {
    onInput();
    setReplies((all) => all.map((r, i) => (i === index ? { ...r, ...change } : r)));
  };

  return (
    <>
      <h3 ref={heading} tabIndex={-1} className="text-sm font-bold m-0 outline-none">
        再確認 {response.questions.length} 件事，草稿會更準確
      </h3>
      {response.questions.map((q, i) => (
        <fieldset key={i} className="border border-border rounded-[10px] px-3 py-2.5 m-0 min-w-0">
          <legend className="text-[13px] font-semibold px-1">{q.question}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2 my-1.5">
            {[...q.options.filter((o) => o !== OTHER && o !== UNSURE), OTHER, UNSURE].map((option) => (
              <label key={option} className="flex items-center gap-1.5 text-[13px] py-1 break-words min-w-0">
                <input type="radio" name={`${id}-${i}`} checked={replies[i].choice === option}
                  onChange={() => update(i, { choice: option })} />
                {option}
              </label>
            ))}
          </div>
          <input
            className={INPUT_CLS} value={replies[i].detail} aria-label={`補充說明：${q.question}`}
            placeholder={replies[i].choice === OTHER ? '請說明' : '補充說明（可不填）'}
            onChange={(e) => update(i, { detail: e.target.value })}
          />
          {problems[i] && <FieldError>{problems[i]}</FieldError>}
          {composed[i] && <div className="mt-2 empty:hidden"><SentText raw={composed[i]} /></div>}
        </fieldset>
      ))}
    </>
  );
}

// ── 相似提醒 ─────────────────────────────────────────────────────────

const QUERY_DELAY = 600;
const QUERY_LIMIT = 3000;

function useSimilar({ title, content, software }: Pick<FormState, 'title' | 'content' | 'software'>) {
  const [result, setResult] = useState<{ items: SimilarRequirement[]; failed: boolean }>({ items: [], failed: false });
  useEffect(() => {
    setResult({ items: [], failed: false });
    if (!title.trim() || !content.trim() || charCount(title) > MAX_TITLE || charCount(content) > MAX_CONTENT) return;
    const controller = new AbortController();
    let current = true;
    let limit = 0;
    const settle = (items: SimilarRequirement[], failed: boolean) => {
      if (!current) return; // 已有更新的查詢或已逾時，忽略過期回應
      current = false;
      window.clearTimeout(limit);
      setResult({ items, failed });
    };
    const start = window.setTimeout(() => {
      limit = window.setTimeout(() => {
        settle([], true);
        controller.abort();
      }, QUERY_LIMIT);
      findSimilarRequirements({ title, content, software }, controller.signal)
        .then((r) => settle(r.items, false))
        .catch(() => settle([], true));
    }, QUERY_DELAY);
    return () => {
      current = false;
      window.clearTimeout(start);
      window.clearTimeout(limit);
      controller.abort();
    };
  }, [title, content, software]);
  return result;
}

function RequirementSummary({ id }: { id: string }) {
  const [req, setReq] = useState<Requirement | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetchRequirement(id, controller.signal).then(setReq).catch((e: unknown) => {
      if (!controller.signal.aborted) {
        setError(e instanceof ApiError && e.status === 404 ? '這筆需求已被刪除。' : '暫時無法讀取這筆需求。');
      }
    });
    return () => controller.abort();
  }, [id]);
  if (error) return <p className="text-xs text-red m-0 mt-2">{error}</p>;
  if (!req) return <p className="text-xs text-text-muted m-0 mt-2">載入中…</p>;
  const facts = [
    ['編號', req.id], ['軟體版本', req.software_version], ['區域', regionOf(req.region)], ['需求來源', req.requester], ['提出日期', req.submitted_date],
    ['希望完成日', req.desired_date], ['預計完成日', req.due_date],
  ].filter(([, value]) => value);
  return (
    <div className="mt-2 pt-2 border-t border-amber-border text-xs">
      <div className="whitespace-pre-wrap break-words max-h-60 overflow-y-auto" tabIndex={0} role="group" aria-label="需求內容（唯讀）">
        {req.content}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 mt-2 mb-0 text-text-sec">
        {facts.map(([label, value]) => (
          <div key={label}><dt className="inline">{label}：</dt><dd className="inline m-0 break-words">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

export function SimilarReminder({ form }: { form: FormState }) {
  const { items, failed } = useSimilar(form);
  const [openId, setOpenId] = useState('');
  return (
    <section aria-label="相似需求"
      className={items.length > 0 ? 'rounded-[10px] bg-amber-bg border border-amber-border px-3 py-2.5' : 'contents'}>
      {/* 朗讀區要一直存在才會念出更新；沒有內容時只從畫面隱藏 */}
      <div role="status" className="empty:sr-only">
        {failed && <p className="text-xs text-text-sec m-0">暫時無法比對，仍可送出</p>}
        {items.length > 0 && <p className="text-[13px] font-bold m-0">已有 {items.length} 筆相似的需求</p>}
      </div>
      {items.length > 0 && (
        <>
          <p className="text-xs text-text-sec m-0 mb-1.5">請先查看是否為同一件事；仍可繼續送出另一筆。</p>
          <ul className="list-none p-0 m-0 flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.id} className="bg-white border border-amber-border rounded-[8px] px-3 py-2">
                <div className="text-[13px] font-semibold break-words">{item.title || `編號 ${item.id}`}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-sec mt-0.5">
                  <span>{softwareOf(item.software)?.label ?? '未指定軟體'}</span>
                  <span>{reqmtStatusOf(item.status).label}</span>
                  <span>{item.matched_by === 'title' ? '標題' : '內容'}相似 {Math.floor(item.score * 100)}%</span>
                  <button type="button" aria-expanded={openId === item.id}
                    aria-label={`${openId === item.id ? '收合' : '查看'}需求：${item.title || item.id}`}
                    onClick={() => setOpenId((id) => (id === item.id ? '' : item.id))}
                    className="ml-auto text-accent font-semibold bg-transparent border-0 py-1 px-0">
                    {openId === item.id ? '收合' : '查看需求'}
                  </button>
                </div>
                {openId === item.id && <RequirementSummary id={item.id} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
