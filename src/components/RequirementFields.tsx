import { type ReactNode } from 'react';
import {
  T, priStyle, regionLabel, reqmtStatusOf, reqmtStatusStyle, softwareStyle,
  type Priority, type Region, type ReqStatus, type Software,
} from '../tokens';
import { fetchRequirementAssignees } from '../api';
import { useApi } from '../hooks/useApi';
import type { FormErrors, FormKey, FormState } from '../requirementForm';

export const STATUS_ORDER: ReqStatus[] = ['pending', 'in-progress', 'done', 'on-hold', 'rejected'];
export const SOFTWARE_ORDER: Software[] = ['human', 'vet', 'hcr', 'viewer'];
export const REGION_ORDER = Object.keys(regionLabel) as Region[];
export const PRIORITY_ORDER: Priority[] = ['high', 'medium', 'low'];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const INPUT_CLS =
  'w-full min-w-0 text-[13px] text-text rounded-[8px] px-3 py-2 bg-white border border-border aria-[invalid=true]:border-red';

export const fieldId = (formId: string, key: FormKey) => `${formId}-${key}`;

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return <p id={id} role="alert" className="text-xs text-red font-semibold m-0 mt-1">{children}</p>;
}

/** 負責人選單；名單由管理員在後台維護。已指派但不在名單中的人仍保留為選項 */
function AssigneeOptions({ current, names }: { current: string[]; names: string[] | null }) {
  const others = [...new Set(current)].filter((name) => name && !names?.includes(name));
  return (
    <>
      <option value="">未指派</option>
      {names?.map((name) => <option key={name} value={name}>{name}</option>)}
      {others.map((name) => <option key={name} value={name}>{name}{names && '（不在名單中）'}</option>)}
    </>
  );
}

/**
 * 提出／編輯需求的所有欄位。手動表單與 AI 預覽共用；
 * AI 預覽以 badges（來源標示）與 notes（依據、新建議）加註。
 */
export default function RequirementFields({
  formId, form, original, onChange, errors, titleRequired, canManage, showDevNotes = false, tall = false, badges = {}, notes = {},
}: {
  formId: string;
  form: FormState;
  original: FormState;
  onChange: (key: FormKey, value: string) => void;
  errors: FormErrors;
  titleRequired: boolean;
  /** 顯示並可填「開發狀態」區（進度、預計完成日…）：建立時限管理員，編輯時 manager+ */
  canManage: boolean;
  /** 顯示「開發者備註」：只有 manager+ 編輯時 */
  showDevNotes?: boolean;
  tall?: boolean;
  badges?: Partial<Record<FormKey, string>>;
  notes?: Partial<Record<FormKey, ReactNode>>;
}) {
  // 舊資料的日期可能不是 YYYY-MM-DD（date 欄位顯示不出來）—— 提示原值，未修改就不會覆寫。
  const badSubmitted = !!original.submitted_date && !ISO_DATE.test(original.submitted_date);
  const legacyStatus = !(STATUS_ORDER as string[]).includes(original.status);
  const assignees = useApi<string[]>(
    (signal) => (canManage ? fetchRequirementAssignees(signal) : Promise.resolve([])),
    [canManage]
  );

  const control = (key: FormKey) => ({
    id: fieldId(formId, key),
    className: INPUT_CLS,
    'aria-invalid': !!errors[key],
    'aria-describedby':
      [badges[key] && 'badge', errors[key] && 'error', typeof notes[key] === 'string' && 'note']
        .filter(Boolean).map((part) => `${fieldId(formId, key)}-${part}`).join(' ') || undefined,
    onChange: (e: { target: { value: string } }) => onChange(key, e.target.value),
  });

  const field = (key: FormKey, label: string, input: ReactNode, hint?: ReactNode) => {
    const id = fieldId(formId, key);
    return (
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-2 mb-1">
          <label htmlFor={id} className="text-[11px] font-bold text-text-muted tracking-[0.5px]">{label}</label>
          {badges[key] && (
            <span id={`${id}-badge`}
              className="text-[11px] font-semibold text-accent-strong bg-accent-bg border border-accent-border rounded px-1.5 whitespace-nowrap">
              {badges[key]}
            </span>
          )}
        </div>
        {input}
        {hint && <span className="block text-[11px] mt-1" style={{ color: T.amber }}>{hint}</span>}
        {errors[key] && <FieldError id={`${id}-error`}>{errors[key]}</FieldError>}
        {notes[key] && <div id={`${id}-note`} className="text-xs text-text-sec mt-1">{notes[key]}</div>}
      </div>
    );
  };

  return (
    <>
      {field('title', titleRequired ? '標題 *' : '標題',
        <input {...control('title')} value={form.title}
          placeholder={titleRequired ? '用一句話說明需求' : '尚未填寫，目前以內容第一行代替'} />)}
      {field('content', '需求內容 *',
        <textarea {...control('content')} value={form.content} placeholder="描述需求內容…"
          style={{ minHeight: tall ? 340 : 96, resize: 'vertical' }} />)}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('requester', '需求來源（通常是客戶名稱）',
          <input {...control('requester')} value={form.requester} placeholder="例如 ○○醫院" />)}
        {field('desired_date', '希望完成日',
          <input type="date" {...control('desired_date')} value={form.desired_date} />)}
        {field('priority', '急迫性',
          <select {...control('priority')} value={form.priority}>
            {PRIORITY_ORDER.map((p) => <option key={p} value={p}>{priStyle[p].label}</option>)}
          </select>)}
        {field('software', '軟體',
          <select {...control('software')} value={form.software}>
            <option value="">（未指定）</option>
            {SOFTWARE_ORDER.map((s) => <option key={s} value={s}>{softwareStyle[s].label}</option>)}
          </select>)}
        {field('software_version', '軟體版本',
          <input {...control('software_version')} value={form.software_version} placeholder="目前使用的版本，例如 1.8.3.0" />)}
        {field('region', '區域',
          <select {...control('region')} value={form.region}>
            <option value="">（未指定）</option>
            {REGION_ORDER.map((r) => <option key={r} value={r}>{regionLabel[r]}</option>)}
          </select>)}
      </div>

      {canManage ? (
        <>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs font-bold text-text">開發狀態</span>
            <span className="flex-1 h-px" style={{ background: T.border }} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field('due_date', '預計完成日（填了就排入行程表）',
              <input type="date" {...control('due_date')} value={form.due_date} />,
              form.desired_date && form.due_date > form.desired_date && `晚於希望完成日 ${form.desired_date}`)}
            {field('status', '進度',
              <select {...control('status')} value={form.status}>
                {legacyStatus && (
                  <option value={original.status} disabled>{reqmtStatusOf(original.status).label}</option>
                )}
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{reqmtStatusStyle[s].label}</option>)}
              </select>)}
            {field('submitted_date', '提出日期',
              <input type="date" {...control('submitted_date')}
                value={ISO_DATE.test(form.submitted_date) ? form.submitted_date : ''} />,
              badSubmitted && form.submitted_date === original.submitted_date &&
                `原值「${original.submitted_date}」格式不正確；不修改就會保留原值。`)}
            {field('completed_date', '完成日期',
              <input type="date" {...control('completed_date')} value={form.completed_date} />)}
            {field('target_version', '發布版本 Release Version',
              <input {...control('target_version')} value={form.target_version} placeholder="例如 1.8.3.0" />)}
            {field('assignee', '負責人',
              <select {...control('assignee')} value={form.assignee}>
                <AssigneeOptions current={[original.assignee, form.assignee]} names={assignees.data} />
              </select>,
              assignees.error ? '讀不到負責人名單，請稍後重新開啟。'
                : assignees.data?.length === 0 && '名單還沒有人，請管理員在後台「負責人名單」加入。')}
            {field('dev_id', '開發編號（JIRA）',
              <input {...control('dev_id')} value={form.dev_id} />)}
          </div>
          {showDevNotes && field('dev_notes', '開發者備註（只有開發者與管理員看得到）',
            <textarea {...control('dev_notes')} value={form.dev_notes}
              placeholder="例如 commit 編號、修改內容、注意事項"
              style={{ minHeight: 96, resize: 'vertical' }} />)}
        </>
      ) : (
        <div className="text-xs text-text-sec rounded-[8px] px-3 py-2 bg-accent-bg border border-accent-border">
          送出後會先列在「未排程」；開發人員評估出預計完成日後，就會出現在行程表上。
        </div>
      )}
    </>
  );
}
