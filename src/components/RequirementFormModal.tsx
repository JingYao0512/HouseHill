import { useCallback, useEffect, useId, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  ApiError, auth, createRequirement, draftRequirement, fetchRequirements, personLabel, refreshNickname, updateRequirement,
  type AiAction, type AiAnswer, type AiConfig, type Requirement, type RequirementInput,
} from '../api';
import { priStyle, regionOf, softwareOf } from '../tokens';
import {
  AI_FIELDS, SUBMITTER_FIELDS, changedKeys, draftReducer, hasUnsavedInput, initialDraft, initialForm,
  replacesManualInput, validateForm, type AiField, type DraftState, type FormErrors, type FormKey,
} from '../requirementForm';
import { useNickname } from '../hooks/useNickname';
import { prepareForAi } from '../requirementPrivacy';
import Dialog, { DialogButton } from './Dialog';
import NicknameDialog from './NicknameDialog';
import RequirementFields, { fieldId } from './RequirementFields';
import { AiInputStep, AiQuestionStep, SimilarReminder, sourceProblem } from './RequirementAiSteps';

/** 後端最多等模型 20 秒，再加上網路往返 */
const DRAFT_TIMEOUT = 25_000;
const DATE_FIELDS = ['desired_date', 'due_date', 'submitted_date', 'completed_date'] as const;

const MODE_LABEL = { ai: 'AI 智慧建立', manual: '手動填寫' } as const;
type Entry = keyof typeof MODE_LABEL;

function retryHint(seconds: number): string {
  if (!seconds) return '';
  if (seconds < 60) return `約 ${seconds} 秒後可再試。`;
  if (seconds < 3600) return `約 ${Math.ceil(seconds / 60)} 分鐘後可再試。`;
  return `約 ${Math.ceil(seconds / 3600)} 小時後可再試。`;
}

function suggestionText(key: AiField, value: string): string {
  if (key === 'software') return softwareOf(value)?.label ?? '（未指定）';
  if (key === 'region') return regionOf(value) || '（未指定）';
  if (key === 'priority') return priStyle[value as keyof typeof priStyle].label;
  return value || '（空白）';
}

/** 欄位旁的文字標示：AI 建議、系統預設、待確認、已修改 */
function draftBadges(state: DraftState, demo: boolean): Partial<Record<FormKey, string>> {
  const badges: Partial<Record<FormKey, string>> = {};
  for (const key of AI_FIELDS) {
    if (state.touched.includes(key)) badges[key] = '已修改';
    else if (key === 'priority' && !state.priorityReason) badges[key] = '系統預設';
    else if (state.form?.[key]) badges[key] = demo ? '示範建議' : 'AI 建議';
    else if (key === 'software' || key === 'region') badges[key] = '待確認';
  }
  return badges;
}

export default function RequirementFormModal({
  mode, initial, canManage, focusDue = false, ai, onAiRefused, onClose, onSaved, onRefresh,
}: {
  mode: 'create' | 'edit';
  initial?: Requirement;
  /** 可填「開發狀態」區（進度、預計完成日…）：建立時限管理員，編輯時 manager+ */
  canManage: boolean;
  /** 開啟時把焦點放在預計完成日（從「排入行程」進來） */
  focusDue?: boolean;
  /** AI 設定；未提供或未啟用時只有原本的表單 */
  ai?: AiConfig | null;
  /** AI 被拒絕（停用或未開放）：請呼叫端重新讀取設定 */
  onAiRefused?: () => void;
  onClose: () => void;
  onSaved: (req: Requirement) => void;
  /** 視窗已關閉後才建立完成：只需更新清單 */
  onRefresh: () => void;
}) {
  const formId = useId();
  const nickname = useNickname();
  const [naming, setNaming] = useState(false);
  useEffect(() => {
    if (mode === 'create') refreshNickname(); // 畫面要和後端實際記錄的一致
  }, [mode]);
  const [original] = useState(() => initialForm(initial));
  const [openedAt] = useState(() => performance.now());
  const [state, dispatch] = useReducer(draftReducer, original, initialDraft);
  const [chosen, setChosen] = useState<Entry | null>(null);
  const aiAvailable = mode === 'create' && ai?.enabled === true;
  const entry: Entry = aiAvailable ? chosen ?? 'ai' : 'manual';

  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ReactNode>(null);
  /** 送出後沒有收到明確結果：再送之前要先確認，避免重複建立 */
  const [unknownResult, setUnknownResult] = useState(false);

  const [busy, setBusy] = useState<AiAction | null>(null);
  const [aiError, setAiError] = useState('');
  const [notice, setNotice] = useState('');
  const [showInputErrors, setShowInputErrors] = useState(false);
  const [reply, setReply] = useState<{ answers: AiAnswer[]; problem: string }>({ answers: [], problem: '' });
  const [showReplyProblem, setShowReplyProblem] = useState(false);

  const flight = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(true);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);

  const titleRequired = mode === 'create' || !!original.title;
  const step = entry === 'ai' ? state.phase : 'manual';
  const form = step === 'preview' ? state.form! : state.manual;
  const formVisible = step === 'manual' || step === 'preview';

  // ── AI 請求 ──

  /** 取消進行中的整理；之後才抵達的回應一律忽略 */
  const cancelDraft = useCallback(() => {
    flight.current?.abort();
    flight.current = null;
    setBusy(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      flight.current?.abort();
      flight.current = null;
    };
  }, []);

  const requestDraft = async (action: AiAction, answers: AiAnswer[]) => {
    if (flight.current) return;
    const max = ai?.max_input_chars ?? 200;
    if (sourceProblem(state.source, max)) {
      setShowInputErrors(true);
      dispatch({ type: 'phase', phase: 'input' });
      sourceInput.current?.focus();
      return;
    }
    const controller = new AbortController();
    flight.current = controller;
    setBusy(action);
    setAiError('');
    setNotice('');
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, DRAFT_TIMEOUT);
    try {
      const text = prepareForAi(state.source.trim()).text;
      const response = await draftRequirement({ action, text, answers }, controller.signal);
      if (flight.current !== controller) return;
      if (action === 'generate' && response.questions.length > 0) dispatch({ type: 'questions', response });
      else dispatch({ type: 'draft', response, answers });
      setNotice(action === 'regenerate' ? '草稿已更新，手動修改過的欄位保持不變。' : '');
      setErrors({});
    } catch (e) {
      if (flight.current !== controller) return;
      if (timedOut) setAiError('AI 整理時間過長，請重試或改用手動填寫。');
      else if (e instanceof ApiError) {
        setAiError([e.message, retryHint(e.retryAfter)].filter(Boolean).join(' '));
        if (e.status === 403 || e.status === 503) onAiRefused?.();
      } else setAiError('無法連線到伺服器，請確認網路後重試，或改用手動填寫。');
    } finally {
      window.clearTimeout(timer);
      if (flight.current === controller) {
        flight.current = null;
        setBusy(null);
      }
    }
  };

  // 進入預覽或重新產生完成後，把焦點移到預覽標題，螢幕報讀才會接著念草稿
  const previewReady = step === 'preview' && !busy;
  useEffect(() => {
    // 重新產生期間使用者可能正在改欄位，不搶走輸入焦點
    if (previewReady && !document.activeElement?.matches('input, textarea, select')) previewHeading.current?.focus();
  }, [previewReady]);

  useEffect(() => {
    if (step === 'manual') document.getElementById(fieldId(formId, focusDue ? 'due_date' : 'title'))?.focus();
  }, [step, formId, focusDue]);

  // ── 切換入口 ──

  const toManual = () => {
    cancelDraft();
    setAiError('');
    setErrors({});
    const keepManual = replacesManualInput(state, original) &&
      !window.confirm('手動表單已有內容。要以目前的 AI 草稿取代嗎？\n\n按「取消」會保留原本手動填寫的內容。');
    if (!keepManual) dispatch({ type: 'toManual' });
    setChosen('manual');
  };

  const switchTo = (next: Entry) => {
    if (next === entry || saving) return;
    setNotice('');
    if (next === 'manual') toManual();
    else {
      setErrors({});
      setChosen('ai');
    }
  };

  // 使用中途 AI 被停用：隱藏入口並把目前內容帶入手動表單
  const usingAi = useRef(false);
  useEffect(() => {
    if (usingAi.current && !aiAvailable) {
      toManual();
      setNotice('AI 智慧建立目前無法使用，已將內容帶入手動表單，可以繼續填寫。');
    }
    usingAi.current = entry === 'ai';
  });

  // ── 關閉 ──

  const dirty = hasUnsavedInput(state, original);
  const requestClose = () => {
    const question = saving
      ? '正在送出，關閉後請到清單確認是否已建立。確定要關閉嗎？'
      : dirty && '內容尚未送出，確定要放棄嗎？';
    if (!question || window.confirm(question)) onClose();
  };

  // 其他分頁換了帳號：不能讓新帳號看到或送出前一位的內容
  useEffect(() => {
    const username = auth.getUsername();
    const onStorage = () => {
      if (auth.getUsername() !== username) onClose();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [onClose]);

  // ── 送出 ──

  const edit = (key: FormKey, value: string) => {
    if (step === 'manual' && !chosen) setChosen('manual');
    dispatch({ type: 'edit', target: step === 'preview' ? 'ai' : 'manual', key, value });
    if (errors[key]) setErrors(({ [key]: _fixed, ...rest }) => rest);
  };

  const checkList = async () => {
    try {
      const same = (await fetchRequirements({})).find((r) =>
        r.created_by === auth.getUsername() &&
        r.title?.trim() === form.title.trim() && r.content.trim() === form.content.trim());
      if (!mounted.current) return;
      if (same) {
        // 也可能是更早建立的同文需求，由使用者判斷
        onRefresh();
        setSaveError(`清單中已有你建立的相同需求（編號 ${same.id}，建立於 ${new Date(same.created_at).toLocaleString('zh-TW')}）。若就是這一筆，請直接關閉視窗，不必再送出。`);
        return;
      }
      setUnknownResult(false);
      setSaveError('清單中沒有找到這筆需求，可以再送出一次。');
    } catch {
      if (mounted.current) setSaveError(unknownMessage('仍然無法讀取清單。'));
    }
  };
  const unknownMessage = (lead: string) => (
    <>
      {lead}無法確認是否已建立，請先查看清單，不要直接重送，以免重複。{' '}
      <button type="button" onClick={checkList} className="text-accent underline bg-transparent border-0 p-0 font-semibold">
        查看是否已建立
      </button>
    </>
  );

  const submit = async () => {
    if (submitting.current) return;
    const found = validateForm(form, titleRequired);
    for (const key of DATE_FIELDS) {
      const input = document.getElementById(fieldId(formId, key)) as HTMLInputElement | null;
      if (input?.validity?.badInput) found[key] = '日期不完整或無效，請重新選擇或清空。';
    }
    setErrors(found);
    const first = (Object.keys(form) as FormKey[]).find((key) => found[key]);
    if (first) {
      document.getElementById(fieldId(formId, first))?.focus();
      return;
    }
    if (unknownResult && !window.confirm('上一次送出的結果不明，清單中可能已有這筆需求。確定要再送出一次嗎？')) return;

    let payload: RequirementInput = canManage
      ? form
      : Object.fromEntries(SUBMITTER_FIELDS.map((k) => [k, form[k]]));
    if (mode === 'edit') {
      // 只送有改動的欄位，避免把畫面上沒顯示的舊值（或格式不符的日期）覆寫掉
      payload = Object.fromEntries(changedKeys(form, original).map((k) => [k, form[k]]));
      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
    }
    submitting.current = true;
    cancelDraft();
    setSaving(true);
    setSaveError(null);
    try {
      const saved = mode === 'create'
        ? await createRequirement(payload, {
          // 由草稿轉到手動後送出，仍算 AI 協助的提單
          entry: step === 'preview' || state.linked ? 'ai' : 'manual',
          seconds: Math.ceil((performance.now() - openedAt) / 1000),
        })
        : await updateRequirement(initial!.id, payload);
      if (mounted.current) onSaved(saved);
      else onRefresh();
    } catch (e) {
      if (!mounted.current) return;
      const known = e instanceof ApiError && e.status < 500;
      setUnknownResult(mode === 'create' && !known);
      setSaveError(mode === 'create' && !known
        ? unknownMessage('連線中斷或伺服器沒有正常回應。')
        : e instanceof ApiError ? e.message : '無法連線到伺服器，不確定是否已儲存，請稍後再按一次儲存。');
      setSaving(false);
      submitting.current = false;
    }
  };

  // ── 畫面 ──

  const badges = step === 'preview' ? draftBadges(state, !!ai?.demo) : {};
  const notes: Partial<Record<FormKey, ReactNode>> = {};
  if (step === 'preview') {
    if (state.priorityReason && !state.touched.includes('priority')) {
      notes.priority = `依據：「${state.priorityReason}」`;
    }
    for (const key of AI_FIELDS) {
      const value = state.suggestions[key];
      if (value === undefined) continue;
      notes[key] = (
        <details>
          <summary className="text-accent font-semibold cursor-pointer">AI 有新建議，查看</summary>
          <div className="whitespace-pre-wrap break-words max-h-60 overflow-y-auto bg-bg border border-border rounded-[8px] px-3 py-2 my-1.5">
            {suggestionText(key, value)}
          </div>
          <button type="button" onClick={() => {
            dispatch({ type: 'adopt', key });
            document.getElementById(fieldId(formId, key))?.focus();
          }}
            className="text-xs font-bold text-accent bg-accent-bg border border-accent-border rounded-[6px] px-2.5 py-1">
            採用建議
          </button>
        </details>
      );
    }
    const [customer] = prepareForAi(state.source).names;
    if (customer && !form.requester) {
      notes.requester = (
        <button type="button" onClick={() => {
          edit('requester', customer);
          document.getElementById(fieldId(formId, 'requester'))?.focus();
        }}
          className="text-left text-accent font-semibold bg-transparent border-0 p-0 break-words">
          帶入原文中的「{customer}」（未傳送給 AI）
        </button>
      );
    }
  }

  const footer = busy ? (
    <CancelDraft onCancel={cancelDraft} />
  ) : step === 'input' ? (
    <>
      {state.form && (
        <DialogButton onClick={() => dispatch({ type: 'phase', phase: 'preview' })}>回到草稿</DialogButton>
      )}
      <DialogButton kind="primary" onClick={() => requestDraft('generate', [])}>AI 產生需求單</DialogButton>
    </>
  ) : step === 'questions' ? (
    <>
      <DialogButton onClick={() => dispatch({ type: 'draft', response: state.first!, answers: [] })}>
        略過，看草稿
      </DialogButton>
      <DialogButton kind="primary" onClick={() => {
        setShowReplyProblem(true);
        if (!reply.problem) requestDraft('refine', reply.answers);
      }}>
        套用回答
      </DialogButton>
    </>
  ) : (
    <>
      {step === 'preview' && !saving ? (
        <>
          <DialogButton onClick={() => dispatch({ type: 'phase', phase: 'input' })}>返回修改</DialogButton>
          <DialogButton onClick={() => requestDraft('regenerate', state.answers)}>重新產生</DialogButton>
        </>
      ) : (
        <DialogButton onClick={requestClose}>取消</DialogButton>
      )}
      <DialogButton kind="primary" busy={saving} onClick={submit}>
        {saving ? (mode === 'create' ? '送出中…' : '儲存中…')
          : step === 'preview' ? '確認送出' : mode === 'create' ? '送出' : '儲存'}
      </DialogButton>
    </>
  );

  // 兩個視窗並列而不是巢狀，在暱稱視窗按 Esc 才不會連表單一起關閉
  return (
    <>
    <Dialog title={mode === 'create' ? '提出需求' : '編輯需求'} onClose={requestClose} footer={footer}>
      {aiAvailable && (
        <div role="group" aria-label="建立方式" className="flex rounded-[10px] bg-slate-100 border border-border p-1">
          {(Object.keys(MODE_LABEL) as Entry[]).map((key) => (
            <button key={key} type="button" aria-pressed={entry === key} onClick={() => switchTo(key)}
              className="flex-1 rounded-[8px] border-0 bg-transparent px-2 py-1.5 text-[13px] font-semibold text-text-sec aria-pressed:bg-white aria-pressed:text-accent aria-pressed:shadow">
              {MODE_LABEL[key]}
            </button>
          ))}
        </div>
      )}

      <div role="status" className="empty:sr-only text-xs text-text-sec">
        {busy ? '正在整理需求…' : notice}
      </div>
      {aiError && entry === 'ai' && !busy && (
        <div role="alert" className="text-xs rounded-[8px] px-3 py-2 bg-red-bg border border-red-border text-red font-semibold">
          {aiError}{' '}
          <button type="button" onClick={() => switchTo('manual')}
            className="text-accent underline bg-transparent border-0 p-0 font-semibold">
            改用手動填寫
          </button>
        </div>
      )}

      {step === 'input' && (
        <AiInputStep
          source={state.source} max={ai?.max_input_chars ?? 200} demo={!!ai?.demo}
          showErrors={showInputErrors} inputRef={sourceInput}
          onChange={(value) => {
            cancelDraft();
            setAiError('');
            setShowInputErrors(false);
            dispatch({ type: 'source', value });
          }}
        />
      )}

      {step === 'questions' && state.first && (
        <>
          <AiQuestionStep
            key={state.first.request_id} response={state.first}
            onInput={() => { cancelDraft(); setShowReplyProblem(false); }}
            onAnswers={(answers, problem) => setReply({ answers, problem })}
          />
          {showReplyProblem && reply.answers.length === 0 && (
            <p role="alert" className="text-xs text-red font-semibold m-0">{reply.problem}</p>
          )}
        </>
      )}

      {step === 'preview' && (
        <div>
          <h3 ref={previewHeading} tabIndex={-1} className="text-sm font-bold m-0 outline-none">核對需求草稿</h3>
          <p className="text-xs text-text-sec m-0 mt-0.5">
            {ai?.demo ? '示範模式：以下由固定規則整理，不是 AI 產生的內容，' : '以下由 AI 整理，'}
            尚未送出。請確認內容與原意相符，可直接修改。
          </p>
        </div>
      )}

      {formVisible && mode === 'create' && (
        <p className="text-[13px] text-text-sec m-0 break-words">
          提出者：<strong className="text-text">{personLabel(auth.getUsername() ?? '', nickname)}</strong>
          <button type="button" onClick={() => setNaming(true)}
            className="ml-2 text-xs text-accent underline bg-transparent border-0 p-0 font-semibold">
            {nickname ? '修改暱稱' : '設定暱稱'}
          </button>
        </p>
      )}

      {formVisible && (
        <RequirementFields
          formId={formId} form={form} original={original} onChange={edit} errors={errors} canManage={canManage}
          showDevNotes={canManage && mode === 'edit'} titleRequired={titleRequired} tall={step === 'preview'} badges={badges} notes={notes}
        />
      )}

      {step === 'preview' && (
        <>
          <SimilarReminder form={form} />
          <details className="text-xs border border-border rounded-[8px] px-3 py-2">
            <summary className="font-semibold cursor-pointer">查看原文{state.answers.length > 0 && '與回答'}</summary>
            <div className="whitespace-pre-wrap break-words mt-2">{state.source.trim()}</div>
            {state.answers.map((a, i) => (
              <p key={i} className="m-0 mt-2 break-words">{a.question}<br />→ {a.answer}</p>
            ))}
          </details>
        </>
      )}

      {saveError && formVisible && (
        <div role="alert" className="text-xs text-red font-semibold">{saveError}</div>
      )}
    </Dialog>
    {naming && <NicknameDialog onClose={() => setNaming(false)} />}
    </>
  );
}

/** 產生中唯一的按鈕；原本的按鈕消失後由它接住鍵盤焦點 */
function CancelDraft({ onCancel }: { onCancel: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => ref.current?.querySelector('button')?.focus(), []);
  return <span ref={ref}><DialogButton onClick={onCancel}>取消</DialogButton></span>;
}
