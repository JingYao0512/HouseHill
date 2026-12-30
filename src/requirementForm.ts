/**
 * requirementForm.ts — 提出／編輯需求表單的欄位、驗證，以及 AI 草稿與手動表單之間的狀態轉換。
 *
 * 原文、AI 草稿與手動表單分開保存。第一次從草稿轉手動後，兩邊視為同一份 (linked)，之後的修改會同步，
 * 因此來回切換不會遺失任何一邊的內容。
 */
import type { AiAnswer, AiDraft, AiDraftResponse, Requirement, RequirementInput } from './api';
import { todayStr } from './components/RequirementSchedule';

export const MAX_TITLE = 200;
export const MAX_CONTENT = 5000;
export const MAX_REQUESTER = 200;
export const MAX_VERSION = 100;
export const MAX_DEV_NOTES = 5000;

/** 與後端一致：以字元計（表情符號算一個字），不計首尾空白 */
export const charCount = (text: string) => [...text.trim()].length;

/** 提出者可填的欄位；其餘（進度、預計完成日…）屬於「開發狀態」 */
export const SUBMITTER_FIELDS = [
  'title', 'content', 'requester', 'desired_date', 'priority', 'software', 'software_version', 'region',
] as const;

/** 畫面上可編輯的欄位（舊欄位如類型、備註不再顯示，也不會被送出覆寫） */
export type FormState = Required<
  Pick<
    RequirementInput,
    | (typeof SUBMITTER_FIELDS)[number]
    | 'submitted_date' | 'target_version' | 'status' | 'assignee' | 'dev_id' | 'due_date' | 'completed_date'
    | 'dev_notes'
  >
>;
export type FormKey = keyof FormState;
export type FormErrors = Partial<Record<FormKey, string>>;

export function initialForm(r?: Requirement): FormState {
  return {
    title: r?.title ?? '',
    content: r?.content ?? '',
    requester: r?.requester ?? '',
    desired_date: r?.desired_date ?? '',
    submitted_date: r?.submitted_date ?? (r ? '' : todayStr()),
    priority: r?.priority ?? 'medium',
    target_version: r?.target_version ?? '',
    software: r?.software ?? '',
    software_version: r?.software_version ?? '',
    region: r?.region ?? '',
    status: r?.status ?? 'pending',
    assignee: r?.assignee ?? '',
    dev_id: r?.dev_id ?? '',
    due_date: r?.due_date ?? '',
    completed_date: r?.completed_date ?? '',
    dev_notes: r?.dev_notes ?? '',
  };
}

export function validateForm(form: FormState, titleRequired: boolean): FormErrors {
  const errors: FormErrors = {};
  const limit = (key: 'title' | 'content' | 'requester' | 'software_version' | 'dev_notes', label: string, max: number) => {
    const count = charCount(form[key]);
    if (count > max) errors[key] = `「${label}」最多 ${max} 字，目前 ${count} 字，請精簡。`;
  };
  limit('title', '標題', MAX_TITLE);
  limit('content', '需求內容', MAX_CONTENT);
  limit('requester', '需求來源', MAX_REQUESTER);
  limit('software_version', '軟體版本', MAX_VERSION);
  limit('dev_notes', '開發者備註', MAX_DEV_NOTES);
  if (titleRequired && !form.title.trim()) errors.title = '「標題」為必填。';
  if (!form.content.trim()) errors.content = '「需求內容」為必填。';
  return errors;
}

export const changedKeys = (a: FormState, b: FormState) =>
  (Object.keys(a) as FormKey[]).filter((k) => a[k] !== b[k]);

// ── AI 草稿 ──────────────────────────────────────────────────────────

/** AI 會填的欄位。需求來源、軟體版本與「開發狀態」區永遠由使用者填寫。 */
export const AI_FIELDS = ['title', 'content', 'software', 'region', 'desired_date', 'priority'] as const;
export type AiField = (typeof AI_FIELDS)[number];
const isAiField = (key: FormKey): key is AiField => (AI_FIELDS as readonly string[]).includes(key);

export interface DraftState {
  source: string;
  phase: 'input' | 'questions' | 'preview';
  /** 首份草稿；等使用者回答或略過追問 */
  first: AiDraftResponse | null;
  /** 已套用的回答，重新產生時一併送出 */
  answers: AiAnswer[];
  form: FormState | null;
  /** 手改過的 AI 欄位（含刻意清空），重新產生時不覆寫 */
  touched: AiField[];
  /** 手改欄位的新建議，按「採用建議」才套用 */
  suggestions: Partial<AiDraft>;
  priorityReason: string;
  manual: FormState;
  linked: boolean;
  /** 上次帶入手動表單的原文；沒改過就可以用新的原文取代 */
  carried: string;
}

export type DraftAction =
  | { type: 'source'; value: string }
  | { type: 'questions'; response: AiDraftResponse }
  | { type: 'draft'; response: AiDraftResponse; answers: AiAnswer[] }
  | { type: 'phase'; phase: DraftState['phase'] }
  | { type: 'edit'; target: 'ai' | 'manual'; key: FormKey; value: string }
  | { type: 'adopt'; key: AiField }
  | { type: 'toManual' };

export const initialDraft = (manual: FormState): DraftState => ({
  source: '', phase: 'input', first: null, answers: [], form: null, touched: [], suggestions: {},
  priorityReason: '', manual, linked: false, carried: '',
});

const withForm = (state: DraftState, form: FormState): DraftState => ({
  ...state, form, manual: state.linked ? form : state.manual,
});

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'source':
      return { ...state, source: action.value };

    case 'questions':
      return { ...state, first: action.response, phase: 'questions' };

    case 'draft': {
      const form = { ...(state.form ?? initialForm()) } as FormState;
      const suggestions: Record<string, string> = {};
      for (const key of AI_FIELDS) {
        const value = action.response.draft[key];
        if (!state.touched.includes(key)) (form as Record<string, string>)[key] = value;
        else if (form[key] !== value) suggestions[key] = value;
      }
      return {
        ...withForm(state, form),
        suggestions: suggestions as Partial<AiDraft>,
        priorityReason: action.response.priority_reason,
        answers: action.answers, first: null, phase: 'preview',
      };
    }

    case 'phase':
      return { ...state, phase: action.phase };

    case 'edit': {
      const { key, value, target } = action;
      const base = target === 'ai' ? state.form : state.manual;
      if (!base) return state;
      const form = { ...base, [key]: value } as FormState;
      if (target === 'manual' && !state.linked) return { ...state, manual: form };
      if (!isAiField(key)) return withForm(state, form);
      const suggestions = { ...state.suggestions };
      if (suggestions[key] === value) delete suggestions[key];
      return {
        ...withForm(state, form),
        suggestions,
        touched: state.touched.includes(key) ? state.touched : [...state.touched, key],
      };
    }

    case 'adopt': {
      const value = state.suggestions[action.key];
      if (!state.form || value === undefined) return state;
      const suggestions = { ...state.suggestions };
      delete suggestions[action.key];
      return {
        ...withForm(state, { ...state.form, [action.key]: value } as FormState),
        suggestions,
        touched: state.touched.filter((k) => k !== action.key),
      };
    }

    case 'toManual': {
      if (state.form) return { ...state, manual: state.form, linked: true };
      const source = state.source.trim();
      if (!source || (state.manual.content.trim() && state.manual.content !== state.carried)) return state;
      return { ...state, manual: { ...state.manual, content: source }, carried: source };
    }
  }
}

/** 轉手動會以 AI 草稿取代使用者先前手動輸入的內容，需要先確認 */
export const replacesManualInput = (state: DraftState, original: FormState) =>
  !!state.form && !state.linked &&
  changedKeys(state.manual, original).some((k) => k !== 'content' || state.manual.content !== state.carried);

export const hasUnsavedInput = (state: DraftState, original: FormState) =>
  !!state.source.trim() || !!state.form || changedKeys(state.manual, original).length > 0;
