import { RequirementIssues } from '../components/IssueLinks';
import { useRecordDetail } from '../hooks/useHashRoute';
import { useViewState } from '../hooks/useViewState';
import MissingDetail from '../components/MissingDetail';
import { useState, useMemo, type ReactNode } from 'react';
import { TopBar } from '../components/TopBar';
import { NavHeader } from '../components/NavHeader';
import { MobileNav } from '../components/MobileNav';
import { SearchFAB } from '../components/SearchFAB';
import { MobileSearchOverlay } from '../components/MobileSearchOverlay';
import { SidebarLabel, SidebarItem } from '../components/Sidebar';
import { LoadingState, EmptyState, ErrorState } from '../components/States';
import { Badge } from '../components/Badge';
import {
  T,
  reqmtStatusStyle,
  reqmtStatusOf,
  softwareStyle,
  softwareOf,
  regionLabel,
  regionOf,
  priStyle,
  type ReqStatus,
  type Software,
  type Region,
  type Priority,
} from '../tokens';
import {
  auth,
  fetchRequirements,
  createRequirement,
  updateRequirement,
  deleteRequirement,
  ApiError,
  requirementPreview,
  requirementTitle,
  type Requirement,
  type RequirementInput,
} from '../api';
import { useApi } from '../hooks/useApi';
import type { PageId } from '../types';
import { useIsMobile } from '../hooks/useMediaQuery';
import RequirementSchedule, {
  todayStr,
  isOverdue,
  isScheduled,
  isUnscheduled,
  lateDays,
} from '../components/RequirementSchedule';

interface Props {
  onNav: (id: PageId) => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isManager?: boolean;
  onAdminClick?: () => void;
}

const STATUS_ORDER: ReqStatus[] = ['pending', 'in-progress', 'done', 'on-hold', 'rejected'];
const SOFTWARE_ORDER: Software[] = ['human', 'vet', 'hcr', 'viewer'];
const REGION_ORDER = Object.keys(regionLabel) as Region[];
const PRIORITY_ORDER: Priority[] = ['high', 'medium', 'low'];

type SoftwareFilter = 'all' | Software | 'unset';
type RegionFilter = 'all' | Region | 'unset';

const formatDate = (iso: string) => (iso ? iso.slice(0, 10) : '');
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ── Card ─────────────────────────────────────────────────────────────

function SoftwareBadge({ value, size }: { value: string; size?: 'sm' | 'md' }) {
  const sw = softwareOf(value);
  if (!sw) return null;
  return (
    <Badge color={sw.color} bg={sw.bg} border={sw.border} size={size}>
      {sw.label}
    </Badge>
  );
}

function RegionBadge({ value, size }: { value?: string; size?: 'sm' | 'md' }) {
  const label = regionOf(value);
  if (!label) return null;
  return (
    <Badge color={T.textSec} bg={T.bg} border={T.border} size={size}>
      {label}
    </Badge>
  );
}

function RequirementCard({
  req,
  onClick,
  onSchedule,
  dense = false,
}: {
  req: Requirement;
  onClick: () => void;
  /** 有給就顯示「排入行程」按鈕（manager+，未排程清單用） */
  onSchedule?: () => void;
  dense?: boolean;
}) {
  const st = reqmtStatusOf(req.status);
  const pr = priStyle[req.priority] ?? priStyle.medium;
  const overdue = isOverdue(req);
  return (
    <div
      onClick={onClick}
      className="bg-white cursor-pointer transition-all duration-150 hover:shadow-md"
      style={{
        border: `1px solid ${T.border}`,
        borderRadius: dense ? 8 : 12,
        padding: dense ? '12px 14px' : '14px 18px',
        marginBottom: 10,
        boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
        borderLeft: '3px solid',
        borderLeftColor: pr.color,
      }}
    >
      <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
        <span className="font-mono text-[11px] text-text-muted">{req.id.slice(0, 8)}</span>
        <span className="flex-1 text-sm font-semibold text-text min-w-[120px] truncate">
          {requirementTitle(req)}
        </span>
        <SoftwareBadge value={req.software} size="sm" />
        <RegionBadge value={req.region} size="sm" />
        <Badge color={pr.color} bg={pr.bg} border={pr.border} size="sm">
          {pr.label}
        </Badge>
        <Badge color={st.color} bg={st.bg} border={st.border} size="sm">
          {st.label}
        </Badge>
        {onSchedule && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSchedule();
            }}
            className="px-2.5 py-[3px] text-[11px] font-bold text-accent rounded-[6px] cursor-pointer whitespace-nowrap"
            style={{ background: T.accentBg, border: `1px solid ${T.accentBorder}` }}
          >
            📅 排入行程
          </button>
        )}
      </div>
      {requirementPreview(req) && (
        <div className="text-xs text-text-sec leading-[1.6] mb-1.5 line-clamp-2 break-words">
          {requirementPreview(req)}
        </div>
      )}
      <div className="text-xs text-text-muted flex gap-x-4 gap-y-1 flex-wrap">
        {req.requester && <span>來源：{req.requester}</span>}
        {req.desired_date && <span>希望完成：{req.desired_date}</span>}
        {req.submitted_date && <span>提出：{req.submitted_date}</span>}
        {req.target_version && <span className="font-mono">版本：{req.target_version}</span>}
        {req.assignee && <span>負責：{req.assignee}</span>}
        {req.dev_id && <span className="font-mono">{req.dev_id}</span>}
        {req.due_date && (
          <span
            className={overdue ? 'font-bold' : undefined}
            style={overdue ? { color: T.red } : undefined}
          >
            預計完成：{req.due_date}
            {overdue && '（逾期）'}
          </span>
        )}
        {isUnscheduled(req) && <span style={{ color: T.amber }}>尚未排程</span>}
      </div>
    </div>
  );
}

// ── Detail ───────────────────────────────────────────────────────────

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 text-[13px]">
      <span className="text-text-muted w-20 flex-shrink-0">{label}</span>
      <span className="text-text flex-1 whitespace-pre-wrap break-words">
        {children || <span className="text-text-muted">—</span>}
      </span>
    </div>
  );
}

function RequirementDetail({
  req,
  onBack,
  canManage,
  onEdit,
  onDelete,
  dense = false,
}: {
  req: Requirement;
  onBack: () => void;
  canManage?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  dense?: boolean;
}) {
  const st = reqmtStatusOf(req.status);
  const pr = priStyle[req.priority] ?? priStyle.medium;
  const sw = softwareOf(req.software);
  const overdue = isOverdue(req);
  const late = lateDays(req);
  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-[13px] font-semibold text-accent bg-transparent border-0 cursor-pointer pb-3.5"
      >
        ← 返回{dense ? '' : '列表'}
      </button>
      <div
        className="bg-white"
        style={{
          border: `1px solid ${T.border}`,
          borderRadius: 12,
          padding: dense ? 16 : 24,
          boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2.5 mb-3">
          <span className="font-mono text-[11px] text-text-muted">{req.id}</span>
          <SoftwareBadge value={req.software} />
          <RegionBadge value={req.region} />
          <Badge color={pr.color} bg={pr.bg} border={pr.border}>
            急迫性：{pr.label}
          </Badge>
          <Badge color={st.color} bg={st.bg} border={st.border}>
            {st.label}
          </Badge>
          {overdue && (
            <Badge color={T.red} bg={T.redBg} border={T.redBorder}>
              逾期
            </Badge>
          )}
          {canManage && (
            <div className="ml-auto flex gap-2">
              <button
                onClick={onEdit}
                className="px-3 py-1 text-xs font-bold text-accent rounded-[8px] cursor-pointer"
                style={{ background: T.accentBg, border: `1px solid ${T.accentBorder}` }}
              >
                ✏️ 編輯
              </button>
              <button
                onClick={onDelete}
                className="px-3 py-1 text-xs font-bold text-red rounded-[8px] cursor-pointer"
                style={{ background: T.redBg, border: `1px solid ${T.redBorder}` }}
              >
                刪除
              </button>
            </div>
          )}
        </div>

        {req.title && (
          <h2 className={`${dense ? 'text-base' : 'text-lg'} font-bold text-text mb-3 break-words`}>
            {req.title}
          </h2>
        )}
        <div
          className={`${dense ? 'text-sm' : 'text-base'} text-text leading-[1.7] p-4 bg-bg rounded-[8px] whitespace-pre-wrap mb-4`}
          style={{ border: `1px solid ${T.border}` }}
        >
          {req.content || '（沒有內容）'}
        </div>

        <RequirementIssues key={req.id} id={req.id} />
        <div className={`grid gap-x-6 gap-y-2 ${dense ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <DetailRow label="需求來源">{req.requester}</DetailRow>
          <DetailRow label="提出日期">{req.submitted_date}</DetailRow>
          <DetailRow label="希望完成日">{req.desired_date}</DetailRow>
          <DetailRow label="預計完成日">
            {req.due_date ? (
              <span style={overdue ? { color: T.red, fontWeight: 700 } : undefined}>
                {req.due_date}
                {overdue && '（逾期）'}
                {late > 0 && (
                  <span style={{ color: T.amber, fontWeight: 600 }}>
                    {' '}
                    比希望日晚 {late} 天
                  </span>
                )}
              </span>
            ) : (
              isUnscheduled(req) && <span style={{ color: T.amber }}>尚未排程（待開發評估）</span>
            )}
          </DetailRow>
          <DetailRow label="急迫性">{pr.label}</DetailRow>
          <DetailRow label="軟體">{sw?.label}</DetailRow>
          <DetailRow label="區域">{regionOf(req.region)}</DetailRow>
          <DetailRow label="進度">{st.label}</DetailRow>
          <DetailRow label="負責人">{req.assignee}</DetailRow>
          <DetailRow label="版本">{req.target_version}</DetailRow>
          <DetailRow label="開發編號">{req.dev_id}</DetailRow>
        </div>
        <div
          className="mt-4 pt-3 flex gap-4 text-[11px] text-text-muted"
          style={{ borderTop: `1px solid ${T.borderLight}` }}
        >
          {req.created_by && <span>提出者：{req.created_by}</span>}
          <span>建立：{formatDate(req.created_at)}</span>
          <span>更新：{formatDate(req.updated_at)}</span>
        </div>
      </div>
    </div>
  );
}

// ── 提出 / 編輯 modal（提出：所有登入者；編輯：manager+）───────────────────────────────────

const INPUT_CLS =
  'w-full text-[13px] text-text rounded-[8px] px-3 py-2 outline-none bg-white';
const inputStyle = { border: `1px solid ${T.border}` } as const;

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-bold text-text-muted uppercase tracking-[0.5px] mb-1">
        {label}
      </span>
      {children}
    </label>
  );
}

/** 提出者可填的欄位；其餘（進度、預計完成日…）由 manager 以上評估後填寫 */
const SUBMITTER_FIELDS = ['title', 'content', 'requester', 'desired_date', 'priority', 'software', 'region'] as const;

/** 畫面上可編輯的欄位（舊欄位如類型、備註不再顯示，也不會被送出覆寫） */
type FormState = Required<
  Pick<
    RequirementInput,
    | 'title'
    | 'content'
    | 'requester'
    | 'desired_date'
    | 'submitted_date'
    | 'priority'
    | 'target_version'
    | 'software'
    | 'region'
    | 'status'
    | 'assignee'
    | 'dev_id'
    | 'due_date'
  >
>;

function initialForm(r?: Requirement): FormState {
  return {
    title: r?.title ?? '',
    content: r?.content ?? '',
    requester: r?.requester ?? '',
    desired_date: r?.desired_date ?? '',
    submitted_date: r?.submitted_date ?? (r ? '' : todayStr()),
    priority: r?.priority ?? 'medium',
    target_version: r?.target_version ?? '',
    software: r?.software ?? '',
    region: r?.region ?? '',
    status: r?.status ?? 'pending',
    assignee: r?.assignee ?? '',
    dev_id: r?.dev_id ?? '',
    due_date: r?.due_date ?? '',
  };
}

function RequirementFormModal({
  mode,
  initial,
  canManage,
  focusDue = false,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initial?: Requirement;
  /** manager+：可填「開發評估」區的欄位（進度、預計完成日…） */
  canManage: boolean;
  /** 開啟時把焦點放在預計完成日（從「排入行程」進來） */
  focusDue?: boolean;
  onClose: () => void;
  onSaved: (req: Requirement) => void;
}) {
  const [orig] = useState<FormState>(() => initialForm(initial));
  const [form, setForm] = useState<FormState>(orig);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  // 舊資料的日期可能不是 YYYY-MM-DD（date 欄位顯示不出來）—— 提示原值，未修改就不會覆寫。
  const badSubmitted = mode === 'edit' && !!orig.submitted_date && !ISO_DATE.test(orig.submitted_date);
  const legacyStatus = !(STATUS_ORDER as string[]).includes(orig.status);

  const titleRequired = mode === 'create' || !!orig.title;

  const submit = async () => {
    // 舊需求可能沒有標題，編輯其他欄位時不強制補填；已有的標題不可清空。
    if (titleRequired && !form.title.trim()) {
      setError('「標題」為必填。');
      return;
    }
    if (!form.content.trim()) {
      setError('「需求內容」為必填。');
      return;
    }
    let payload: RequirementInput = canManage
      ? form
      : Object.fromEntries(SUBMITTER_FIELDS.map((k) => [k, form[k]]));
    if (mode === 'edit') {
      // 只送有改動的欄位，避免把畫面上沒顯示的舊值（或格式不符的日期）覆寫掉
      payload = Object.fromEntries(
        (Object.keys(form) as (keyof FormState)[])
          .filter((k) => form[k] !== orig[k])
          .map((k) => [k, form[k]])
      ) as RequirementInput;
      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      const saved =
        mode === 'create'
          ? await createRequirement(payload)
          : await updateRequirement(initial!.id, payload);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,23,42,0.45)' }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[14px] w-full max-w-[640px] max-h-[88vh] overflow-y-auto"
        style={{ boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5 sticky top-0 bg-white"
          style={{ borderBottom: `1px solid ${T.border}` }}
        >
          <span className="text-[15px] font-bold text-text">
            {mode === 'create' ? '提出需求' : '編輯需求'}
          </span>
          <button
            onClick={onClose}
            className="text-text-muted text-lg cursor-pointer bg-transparent border-0 leading-none"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-4 flex flex-col gap-3.5">
          <Labeled label={titleRequired ? '標題 *' : '標題'}>
            <input
              className={INPUT_CLS}
              style={inputStyle}
              value={form.title}
              maxLength={200}
              onChange={(e) => set('title', e.target.value)}
              placeholder={titleRequired ? '用一句話說明需求' : '尚未填寫，目前以內容第一行代替'}
              autoFocus={!focusDue}
            />
          </Labeled>
          <Labeled label="需求內容 *">
            <textarea
              className={INPUT_CLS}
              style={{ ...inputStyle, minHeight: 96, resize: 'vertical' }}
              value={form.content}
              onChange={(e) => set('content', e.target.value)}
              placeholder="描述需求內容…"
            />
          </Labeled>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Labeled label="需求來源（通常是客戶名稱）">
              <input
                className={INPUT_CLS}
                style={inputStyle}
                value={form.requester}
                maxLength={200}
                onChange={(e) => set('requester', e.target.value)}
                placeholder="例如 ○○醫院"
              />
            </Labeled>
            <Labeled label="希望完成日">
              <input
                type="date"
                className={INPUT_CLS}
                style={inputStyle}
                value={form.desired_date}
                onChange={(e) => set('desired_date', e.target.value)}
              />
            </Labeled>
            <Labeled label="急迫性">
              <select
                className={INPUT_CLS}
                style={inputStyle}
                value={form.priority}
                onChange={(e) => set('priority', e.target.value as Priority)}
              >
                {PRIORITY_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {priStyle[p].label}
                  </option>
                ))}
              </select>
            </Labeled>
            <Labeled label="軟體">
              <select
                className={INPUT_CLS}
                style={inputStyle}
                value={form.software}
                onChange={(e) => set('software', e.target.value as Software | '')}
              >
                <option value="">（未指定）</option>
                {SOFTWARE_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {softwareStyle[s].label}
                  </option>
                ))}
              </select>
            </Labeled>
            <Labeled label="區域">
              <select
                className={INPUT_CLS}
                style={inputStyle}
                value={form.region}
                onChange={(e) => set('region', e.target.value as Region | '')}
              >
                <option value="">（未指定）</option>
                {REGION_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {regionLabel[r]}
                  </option>
                ))}
              </select>
            </Labeled>
          </div>

          {!canManage && (
            <div
              className="text-xs text-text-sec rounded-[8px] px-3 py-2"
              style={{ background: T.accentBg, border: `1px solid ${T.accentBorder}` }}
            >
              送出後會先列在「未排程」；開發人員評估出預計完成日後，就會出現在行程表上。
            </div>
          )}

          {canManage && (
            <>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-bold text-text">開發評估</span>
                <span className="flex-1 h-px" style={{ background: T.border }} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Labeled label="預計完成日（填了就排入行程表）">
                  <input
                    type="date"
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={form.due_date}
                    autoFocus={focusDue}
                    onChange={(e) => set('due_date', e.target.value)}
                  />
                  {form.desired_date && form.due_date > form.desired_date && (
                    <span className="block text-[11px] mt-1" style={{ color: T.amber }}>
                      晚於希望完成日 {form.desired_date}
                    </span>
                  )}
                </Labeled>
                <Labeled label="進度">
                  <select
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={form.status}
                    onChange={(e) => set('status', e.target.value as ReqStatus)}
                  >
                    {legacyStatus && (
                      <option value={orig.status} disabled>
                        {reqmtStatusOf(orig.status).label}
                      </option>
                    )}
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {reqmtStatusStyle[s].label}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label="提出日期">
                  <input
                    type="date"
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={ISO_DATE.test(form.submitted_date) ? form.submitted_date : ''}
                    onChange={(e) => set('submitted_date', e.target.value)}
                  />
                  {badSubmitted && form.submitted_date === orig.submitted_date && (
                    <span className="block text-[11px] mt-1" style={{ color: T.amber }}>
                      原值「{orig.submitted_date}」格式不正確；不修改就會保留原值。
                    </span>
                  )}
                </Labeled>
                <Labeled label="版本">
                  <input
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={form.target_version}
                    onChange={(e) => set('target_version', e.target.value)}
                    placeholder="例如 1.8.3.0"
                  />
                </Labeled>
                <Labeled label="負責人">
                  <input
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={form.assignee}
                    onChange={(e) => set('assignee', e.target.value)}
                  />
                </Labeled>
                <Labeled label="開發編號（JIRA）">
                  <input
                    className={INPUT_CLS}
                    style={inputStyle}
                    value={form.dev_id}
                    onChange={(e) => set('dev_id', e.target.value)}
                  />
                </Labeled>
              </div>
            </>
          )}

          {error && <div className="text-xs text-red font-semibold">{error}</div>}
        </div>

        <div
          className="flex justify-end gap-2 px-5 py-3.5 sticky bottom-0 bg-white"
          style={{ borderTop: `1px solid ${T.border}` }}
        >
          <button
            onClick={onClose}
            className="px-4 py-2 text-[13px] font-semibold text-text-sec rounded-[8px] cursor-pointer bg-white"
            style={{ border: `1px solid ${T.border}` }}
          >
            取消
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="px-4 py-2 text-[13px] font-bold text-white bg-primary rounded-[8px] cursor-pointer border-0 disabled:opacity-60"
          >
            {saving ? '儲存中…' : mode === 'create' ? '送出' : '儲存'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Shared list logic ────────────────────────────────────────────────

type ModalState = { mode: 'create' | 'edit'; req?: Requirement; focusDue?: boolean } | null;

function matchReq(r: Requirement, q: string) {
  const s = q.toLowerCase();
  return [r.title, r.content, r.id, r.requester, r.assignee, r.dev_id, r.target_version, regionOf(r.region)].some(
    (v) => !!v && v.toLowerCase().includes(s)
  );
}

const matchSoftware = (r: Requirement, f: SoftwareFilter) =>
  f === 'all' ? true : f === 'unset' ? !softwareOf(r.software) : r.software === f;

const matchRegion = (r: Requirement, f: RegionFilter) =>
  f === 'all' ? true : f === 'unset' ? !regionOf(r.region) : r.region === f;

// ── Sorting ──────────────────────────────────────────────────────────

type SortKey = 'priority' | 'submitted' | 'due' | 'updated';
type SortDir = 'asc' | 'desc';

const SORT_LABEL: Record<SortKey, string> = {
  priority: '急迫性',
  submitted: '提出日期',
  due: '預計完成日',
  updated: '更新日期',
};
const SORT_KEYS = Object.keys(SORT_LABEL) as SortKey[];
const PRIORITY_RANK: Record<Priority, number> = { high: 3, medium: 2, low: 1 };

// 方向標籤依排序欄位而異（優先序講高低，完成日講早晚，其餘講新舊）。
const dirLabel = (key: SortKey, dir: SortDir) => {
  if (key === 'priority') return dir === 'desc' ? '高 → 低' : '低 → 高';
  if (key === 'due') return dir === 'asc' ? '早 → 晚' : '晚 → 早';
  return dir === 'desc' ? '新 → 舊' : '舊 → 新';
};

const dateOf = (r: Requirement, key: Exclude<SortKey, 'priority'>) =>
  key === 'submitted' ? r.submitted_date : key === 'due' ? r.due_date : r.updated_at;

/** 依欄位排序；未填日期的一律排最後，不受升冪/降冪影響。 */
function sortReqs(list: Requirement[], key: SortKey, dir: SortDir): Requirement[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (key === 'priority') {
      const d = (PRIORITY_RANK[a.priority] ?? 0) - (PRIORITY_RANK[b.priority] ?? 0);
      // 同優先序時，以最近更新者優先
      return d !== 0 ? d * sign : (b.updated_at || '').localeCompare(a.updated_at || '');
    }
    const av = dateOf(a, key);
    const bv = dateOf(b, key);
    if (!av && !bv) return 0;
    if (!av) return 1;
    if (!bv) return -1;
    // 日期為 YYYY-MM-DD、updated_at 為 ISO 8601，皆可字典序比較
    return av.localeCompare(bv) * sign;
  });
}

function SortControl({
  sortKey,
  sortDir,
  onKey,
  onDir,
  compact = false,
}: {
  sortKey: SortKey;
  sortDir: SortDir;
  onKey: (k: SortKey) => void;
  onDir: (d: SortDir) => void;
  compact?: boolean;
}) {
  const size = compact ? 'text-[11px]' : 'text-xs';
  return (
    <div className="flex items-center gap-1.5">
      <select
        value={sortKey}
        onChange={(e) => {
          const k = e.target.value as SortKey;
          onKey(k);
          // 預計完成日通常想看「最近要到期的」，切換時預設早 → 晚
          if (k === 'due') onDir('asc');
        }}
        aria-label="排序依據"
        className={`${size} font-semibold text-text-sec rounded-[6px] bg-white outline-none cursor-pointer ${
          compact ? 'px-1.5 py-1' : 'px-2 py-1'
        }`}
        style={{ border: `1px solid ${T.border}` }}
      >
        {SORT_KEYS.map((k) => (
          <option key={k} value={k}>
            排序：{SORT_LABEL[k]}
          </option>
        ))}
      </select>
      <button
        onClick={() => onDir(sortDir === 'asc' ? 'desc' : 'asc')}
        title="切換排序方向"
        className={`${size} font-semibold text-text-sec rounded-[6px] bg-white cursor-pointer whitespace-nowrap ${
          compact ? 'px-1.5 py-1' : 'px-2 py-1'
        }`}
        style={{ border: `1px solid ${T.border}` }}
      >
        {sortDir === 'desc' ? '↓' : '↑'} {dirLabel(sortKey, sortDir)}
      </button>
    </div>
  );
}

// ── Views：行程表 / 未排程 / 全部 ────────────────────────────────────

type View = 'schedule' | 'unscheduled' | 'all';

const VIEW_LABEL: Record<View, string> = {
  schedule: '行程表',
  unscheduled: '未排程',
  all: '全部需求',
};
const VIEWS = Object.keys(VIEW_LABEL) as View[];

/** 未排程清單的順序：急迫性高 → 低，其次希望完成日早的在前（未填排最後），再其次最近更新 */
function sortUnscheduled(list: Requirement[]): Requirement[] {
  return [...list].sort((a, b) => {
    const p = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
    if (p !== 0) return p;
    const ad = a.desired_date || '';
    const bd = b.desired_date || '';
    if (ad !== bd) {
      if (!ad) return 1;
      if (!bd) return -1;
      return ad.localeCompare(bd);
    }
    return (b.updated_at || '').localeCompare(a.updated_at || '');
  });
}

function usePreference<T extends string>(name: string, choices: readonly T[], fallback: T) {
  const key = 'hh-requirements-' + name + '-' + auth.getUsername();
  const [value, setValue] = useState<T | null>(() => {
    try {
      const stored = localStorage.getItem(key) as T;
      return choices.includes(stored) ? stored : null;
    } catch { return null; }
  });
  return [value ?? fallback, (next: T) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* 仍保留本次選擇 */ }
  }] as const;
}

function useRequirementView(reqs: Requirement[]) {
  const hasSchedule = reqs.some(r => isScheduled(r) && r.status !== 'done');
  return usePreference('view', VIEWS, hasSchedule ? 'schedule' : reqs.some(isUnscheduled) ? 'unscheduled' : 'all');
}

function RequirementTable({ rows, onSelect, onSchedule }: {
  rows: Requirement[];
  onSelect: (req: Requirement) => void;
  onSchedule?: (req: Requirement) => void;
}) {
  return (
    <div className="overflow-x-auto bg-white border border-border rounded-xl">
      <table className="text-xs w-full whitespace-nowrap text-left" aria-label="需求列表">
        <thead className="bg-slate-100 text-text-sec">
          <tr>{['需求摘要', '產品', '區域', '急迫性', '負責人', '希望完成日', '預計完成日', '進度',
            ...(onSchedule ? ['操作'] : [])].map(label =>
            <th className="py-3 px-2" key={label}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(req => {
            const status = reqmtStatusOf(req.status);
            const priority = priStyle[req.priority] ?? priStyle.medium;
            return <tr key={req.id} onClick={() => onSelect(req)}
              className="border-t border-border cursor-pointer hover:bg-blue-50 [&>td]:p-2">
              <td className="min-w-[180px] max-w-[340px]">
                <button className="block w-full text-left text-[13px] font-semibold text-text truncate hover:underline"
                  title={req.content}>{requirementTitle(req)}</button>
                {req.dev_id && <span className="text-text-muted">{req.dev_id}</span>}
              </td>
              <td>{softwareOf(req.software)?.label || '未指定'}</td>
              <td>{regionOf(req.region) || '未指定'}</td>
              <td style={{color: priority.color}} className="font-bold">{priority.label}</td>
              <td className="truncate max-w-[120px]" title={req.assignee}>{req.assignee || '未指派'}</td>
              <td>{req.desired_date || '—'}</td>
              <td style={{color: isOverdue(req) ? T.red : undefined}}>
                {req.due_date || '—'}{isOverdue(req) && ' 逾期'}
              </td>
              <td><Badge color={status.color} bg={status.bg} border={status.border} size="sm">{status.label}</Badge></td>
              {onSchedule && <td><button className="text-accent font-semibold py-1"
                onClick={e => { e.stopPropagation(); onSchedule(req); }}>排入行程</button></td>}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}

function ViewTabs({
  view,
  onView,
  counts,
  compact = false,
}: {
  view: View;
  onView: (v: View) => void;
  counts: Record<View, number>;
  compact?: boolean;
}) {
  return (
    <div
      className="inline-flex rounded-[10px] p-[3px] flex-shrink-0"
      style={{ background: T.borderLight, border: `1px solid ${T.border}` }}
      role="tablist"
    >
      {VIEWS.map((v) => {
        const active = view === v;
        return (
          <button
            key={v}
            role="tab"
            aria-selected={active}
            onClick={() => onView(v)}
            className={`${compact ? 'text-xs px-2.5' : 'text-[13px] px-3.5'} py-1.5 rounded-[8px] font-semibold cursor-pointer border-0 whitespace-nowrap transition-all duration-150`}
            style={{
              background: active ? 'white' : 'transparent',
              color: active ? T.text : T.textMuted,
              boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
            }}
          >
            {VIEW_LABEL[v]}
            <span
              className="ml-1.5 text-[11px] font-bold"
              style={{ color: active ? T.accent : T.textMuted }}
            >
              {counts[v]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ShowDoneToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-text-sec font-medium cursor-pointer whitespace-nowrap">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      顯示已完成
    </label>
  );
}

const UNSCHEDULED_NOTE = '依急迫性與希望完成日排序。已停止的項目可在「全部需求」依進度查看。';

// ── Desktop ──────────────────────────────────────────────────────────

function RequirementsDesktop({ onNav, onLogout, isAdmin, isManager, onAdminClick }: Props) {
  const [showDone, setShowDone] = useViewState('showDone', false);
  const [statusF, setStatusF] = useViewState<'all' | ReqStatus>('status', 'all');
  const [priorityF, setPriorityF] = useViewState<'all' | Priority>('priority', 'all');
  const [softwareF, setSoftwareF] = useViewState<SoftwareFilter>('software', 'all');
  const [regionF, setRegionF] = useViewState<RegionFilter>('region', 'all');
  const [overdueOnly, setOverdueOnly] = useViewState('overdue', false);
  const [query, setQuery] = useViewState('query', '');
  const [sortKey, setSortKey] = useViewState<SortKey>('sort', 'updated');
  const [sortDir, setSortDir] = useViewState<SortDir>('direction', 'desc');
  const [modal, setModal] = useState<ModalState>(null);
  const { data, loading, error, reload } = useApi<Requirement[]>(
    (signal) => fetchRequirements({}, signal),
    []
  );
  const reqs = data ?? [];
  const [view, setView] = useRequirementView(reqs);
  const { selected, setSelected, back, missing } = useRecordDetail('requirements', reqs);
  const missingDetail = <MissingDetail name="需求" back={back} />;

  const [layout, setLayout] = usePreference('layout', ['表格', '卡片'] as const, '表格');
  const [owner, setOwner] = useViewState('owner', 'all');
  const overdueCount = useMemo(() => {
    const today = todayStr();
    return reqs.filter((r) => isOverdue(r, today)).length;
  }, [reqs]);
  const noRegionCount = useMemo(() => reqs.filter((r) => !regionOf(r.region)).length, [reqs]);
  const unsetCount = useMemo(() => reqs.filter((r) => !softwareOf(r.software)).length, [reqs]);

  const stats = useMemo(
    () => [
      { label: '全部', val: reqs.length, color: T.text },
      {
        label: '已排程',
        val: reqs.filter((r) => isScheduled(r) && r.status !== 'done').length,
        color: T.accent,
      },
      { label: '未排程', val: reqs.filter(isUnscheduled).length, color: T.amber },
      { label: '逾期', val: overdueCount, color: T.red },
      { label: '已完成', val: reqs.filter((r) => r.status === 'done').length, color: T.green },
    ],
    [reqs, overdueCount]
  );

  // 軟體／區域／急迫性／搜尋對三個檢視都生效；進度與「只看逾期」只用在「全部需求」
  const base = useMemo(() => {
    let list = reqs;
    if (owner === 'mine') list = list.filter(r => r.created_by === auth.getUsername());
    if (owner === 'unassigned') list = list.filter(r => !r.assignee);
    if (owner === 'assigned') list = list.filter(r => r.assignee === auth.getUsername());
    if (priorityF !== 'all') list = list.filter((r) => r.priority === priorityF);
    if (softwareF !== 'all') list = list.filter((r) => matchSoftware(r, softwareF));
    if (regionF !== 'all') list = list.filter((r) => matchRegion(r, regionF));
    const q = query.trim();
    if (q) list = list.filter((r) => matchReq(r, q));
    return list;
  }, [reqs, priorityF, softwareF, regionF, query, owner]);

  const scheduled = useMemo(
    () => base.filter((r) => isScheduled(r) && (showDone || r.status !== 'done')),
    [base, showDone]
  );
  const unscheduled = useMemo(() => sortUnscheduled(base.filter(isUnscheduled)), [base]);
  const allList = useMemo(() => {
    const today = todayStr();
    let list = base;
    if (statusF !== 'all') list = list.filter((r) => r.status === statusF);
    if (overdueOnly) list = list.filter((r) => isOverdue(r, today));
    return sortReqs(list, sortKey, sortDir);
  }, [base, statusF, overdueOnly, sortKey, sortDir]);

  const counts: Record<View, number> = {
    schedule: scheduled.length,
    unscheduled: unscheduled.length,
    all: allList.length,
  };

  const handleSearch = (q: string) => {
    setQuery(q);
    if (selected) setSelected(null);
  };

  const handleDelete = async (req: Requirement) => {
    if (!window.confirm(`確定刪除此需求？\n\n${requirementTitle(req)}`)) return;
    await deleteRequirement(req.id);
    setSelected(null);
    reload();
  };

  const count = (n: number) => <span className="text-[11px] text-text-muted">{n}</span>;
  const filtering = owner !== 'all' || !!query.trim() || priorityF !== 'all' || softwareF !== 'all' || regionF !== 'all';

  return (
    <div className="w-full h-full flex flex-col bg-bg">
      <TopBar />
      <NavHeader
        active="requirements"
        onNav={onNav}
        search={{ value: query, onChange: handleSearch, placeholder: '搜尋需求' }}
        onLogout={onLogout}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />
      <div
        className="bg-white px-6 py-2.5 flex gap-3 flex-shrink-0 items-center"
        style={{ borderBottom: `1px solid ${T.border}` }}
      >
        {stats.map((s, i) => (
          <div
            key={s.label}
            className="flex items-center gap-2 px-4 py-1.5 rounded-lg"
            style={{
              background: i === 0 ? T.bg : T.surface,
              border: `1px solid ${i === 0 ? T.border : T.borderLight}`,
            }}
          >
            <div className="text-xl font-extrabold leading-none" style={{ color: s.color }}>
              {s.val}
            </div>
            <div className="text-xs text-text-sec font-medium">{s.label}</div>
          </div>
        ))}
        <button
          onClick={() => setModal({ mode: 'create' })}
          className="ml-auto flex items-center gap-1.5 px-4 py-[7px] bg-primary text-white border-0 rounded-[8px] text-[13px] font-bold cursor-pointer"
        >
          + 提出需求
        </button>
      </div>
      <div className="flex flex-1 overflow-hidden">
        <aside className="w-[200px] bg-white border-r border-border px-2.5 py-4 flex-shrink-0 overflow-y-auto">
          <SidebarLabel>軟體</SidebarLabel>
          <SidebarItem active={softwareF === 'all'} onClick={() => setSoftwareF('all')}>
            全部
          </SidebarItem>
          {SOFTWARE_ORDER.map((s) => (
            <SidebarItem
              key={s}
              active={softwareF === s}
              onClick={() => setSoftwareF(s)}
              dotColor={softwareStyle[s].color}
              trailing={count(reqs.filter((r) => r.software === s).length)}
            >
              {softwareStyle[s].label}
            </SidebarItem>
          ))}
          {unsetCount > 0 && (
            <SidebarItem
              active={softwareF === 'unset'}
              onClick={() => setSoftwareF('unset')}
              trailing={count(unsetCount)}
            >
              未指定
            </SidebarItem>
          )}
          <div className="h-px my-3" style={{ background: T.border }} />
          <SidebarLabel>急迫性</SidebarLabel>
          <SidebarItem active={priorityF === 'all'} onClick={() => setPriorityF('all')}>
            全部
          </SidebarItem>
          {PRIORITY_ORDER.map((p) => (
            <SidebarItem
              key={p}
              active={priorityF === p}
              onClick={() => setPriorityF(p)}
              dotColor={priStyle[p].color}
            >
              {priStyle[p].label}
            </SidebarItem>
          ))}
          <div className="h-px my-3" style={{ background: T.border }} />
          <SidebarLabel>區域</SidebarLabel>
          <SidebarItem active={regionF === 'all'} onClick={() => setRegionF('all')}>
            全部
          </SidebarItem>
          {REGION_ORDER.map((r) => (
            <SidebarItem
              key={r}
              active={regionF === r}
              onClick={() => setRegionF(r)}
              trailing={count(reqs.filter((x) => x.region === r).length)}
            >
              {regionLabel[r]}
            </SidebarItem>
          ))}
          {noRegionCount > 0 && (
            <SidebarItem
              active={regionF === 'unset'}
              onClick={() => setRegionF('unset')}
              trailing={count(noRegionCount)}
            >
              未指定
            </SidebarItem>
          )}
          {view === 'all' && (
            <>
              <div className="h-px my-3" style={{ background: T.border }} />
              <SidebarLabel>進度</SidebarLabel>
              <SidebarItem active={statusF === 'all'} onClick={() => setStatusF('all')}>
                全部
              </SidebarItem>
              {STATUS_ORDER.map((s) => (
                <SidebarItem
                  key={s}
                  active={statusF === s}
                  onClick={() => setStatusF(s)}
                  dotColor={reqmtStatusStyle[s].color}
                >
                  {reqmtStatusStyle[s].label}
                </SidebarItem>
              ))}
              <SidebarItem
                active={overdueOnly}
                onClick={() => setOverdueOnly((v) => !v)}
                dotColor={T.red}
                activeBg={T.redBg}
                activeBorder={T.redBorder}
                activeColor={T.red}
                trailing={count(overdueCount)}
              >
                只看逾期
              </SidebarItem>
            </>
          )}
        </aside>
        <main className="flex-1 overflow-y-auto px-6 py-5">
          {loading && <LoadingState />}
          {error && <ErrorState message={error} onRetry={reload} />}
          {!loading && !error && (
            missing ? missingDetail : selected ? (
              <RequirementDetail
                req={selected}
                onBack={back}
                canManage={isManager}
                onEdit={() => setModal({ mode: 'edit', req: selected })}
                onDelete={() => handleDelete(selected)}
              />
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                  <ViewTabs view={view} onView={setView} counts={counts} />
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select aria-label="負責範圍" className="bg-white border border-border rounded-lg p-1.5 text-xs"
                      value={owner} onChange={e => setOwner(e.target.value)}>
                      <option value="all">所有人</option>
                      <option value="mine">我提出的</option>
                      <option value="assigned">指派給我</option>
                      <option value="unassigned">未指派</option>
                    </select>
                    {view !== 'schedule' && <div className="inline-flex rounded-lg bg-slate-100 p-1">
                      {(['表格', '卡片'] as const).map(mode =>
                        <button key={mode} aria-pressed={mode === layout} onClick={() => setLayout(mode)}
                          className="rounded px-2.5 py-1 text-xs font-semibold aria-pressed:bg-white aria-pressed:text-accent">
                          {mode}
                        </button>)}
                    </div>}
                    {view === 'schedule' && (
                      <>
                        <span className="text-xs text-text-muted whitespace-nowrap">
                          今天 {todayStr()}
                        </span>
                        <ShowDoneToggle checked={showDone} onChange={setShowDone} />
                      </>
                    )}
                    {view === 'all' && (
                      <SortControl
                        sortKey={sortKey}
                        sortDir={sortDir}
                        onKey={setSortKey}
                        onDir={setSortDir}
                      />
                    )}
                  </div>
                </div>

                {view === 'schedule' && (
                  <RequirementSchedule
                    reqs={scheduled}
                    onSelect={setSelected}
                    emptyHint={filtering ? '此篩選條件下沒有已排程的需求。' : undefined}
                  />
                )}

                {view === 'unscheduled' &&
                  (unscheduled.length === 0 ? (
                    <EmptyState
                      title="沒有未排程的需求"
                      hint={filtering ? '此篩選條件下沒有資料。' : '所有處理中的需求都已排入行程表。'}
                    />
                  ) : (
                    <>
                      <div className="text-xs text-text-muted mb-3">{UNSCHEDULED_NOTE}</div>
                      {layout === '表格' ? <RequirementTable rows={unscheduled} onSelect={setSelected}
                        onSchedule={isManager ? req => setModal({ mode: 'edit', req, focusDue: true }) : undefined} />
                        : unscheduled.map((req) => (
                        <RequirementCard
                          key={req.id}
                          req={req}
                          onClick={() => setSelected(req)}
                          onSchedule={
                            isManager
                              ? () => setModal({ mode: 'edit', req, focusDue: true })
                              : undefined
                          }
                        />
                      ))}
                    </>
                  ))}

                {view === 'all' &&
                  (allList.length === 0 ? (
                    <EmptyState
                      title={reqs.length ? '沒有符合篩選條件的需求' : '目前沒有需求'}
                      hint={reqs.length ? '請調整篩選條件或關鍵字。' : '可由右上角「提出需求」開始。'}
                    />
                  ) : (
                    layout === '表格' ? <RequirementTable rows={allList} onSelect={setSelected} /> :
                    allList.map((req) => (
                      <RequirementCard key={req.id} req={req} onClick={() => setSelected(req)} />
                    ))
                  ))}
              </>
            )
          )}
        </main>
      </div>

      {modal && (
        <RequirementFormModal
          mode={modal.mode}
          initial={modal.req}
          canManage={!!isManager}
          focusDue={modal.focusDue}
          onClose={() => setModal(null)}
          onSaved={(saved) => {
            if (modal.mode === 'create') setView(saved.due_date ? 'schedule' : 'unscheduled');
            setModal(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

// ── Mobile ───────────────────────────────────────────────────────────

const MOBILE_SELECT_CLS =
  'text-[11px] font-semibold text-text-sec rounded-[6px] bg-white outline-none cursor-pointer px-1.5 py-1';

function RequirementsMobile({ onNav, onLogout, isAdmin, isManager, onAdminClick }: Props) {
  const [showDone, setShowDone] = useViewState('showDone', false);
  const [statusF, setStatusF] = useViewState<'all' | ReqStatus | 'overdue'>('mobileStatus', 'all');
  const [softwareF, setSoftwareF] = useViewState<SoftwareFilter>('software', 'all');
  const [regionF, setRegionF] = useViewState<RegionFilter>('region', 'all');
  const [sortKey, setSortKey] = useViewState<SortKey>('sort', 'updated');
  const [sortDir, setSortDir] = useViewState<SortDir>('direction', 'desc');
  const [priorityF, setPriorityF] = useViewState<'all' | Priority>('priority', 'all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const { data, loading, error, reload } = useApi<Requirement[]>(
    (signal) => fetchRequirements({}, signal),
    []
  );
  const reqs = data ?? [];
  const [view, setView] = useRequirementView(reqs);
  const { selected, setSelected, back, missing } = useRecordDetail('requirements', reqs);
  const missingDetail = <MissingDetail name="需求" back={back} />;

  const base = useMemo(
    () => reqs.filter(r => matchSoftware(r, softwareF) && matchRegion(r, regionF) && (priorityF === 'all' || priorityF === r.priority)),
    [reqs, softwareF, regionF, priorityF]
  );
  const scheduled = useMemo(
    () => base.filter((r) => isScheduled(r) && (showDone || r.status !== 'done')),
    [base, showDone]
  );
  const unscheduled = useMemo(() => sortUnscheduled(base.filter(isUnscheduled)), [base]);
  const allList = useMemo(() => {
    const today = todayStr();
    let list = base;
    if (statusF === 'overdue') list = list.filter((r) => isOverdue(r, today));
    else if (statusF !== 'all') list = list.filter((r) => r.status === statusF);
    return sortReqs(list, sortKey, sortDir);
  }, [base, statusF, sortKey, sortDir]);

  const counts: Record<View, number> = {
    schedule: scheduled.length,
    unscheduled: unscheduled.length,
    all: allList.length,
  };

  const renderResult = {
    match: (item: Requirement, q: string) => matchReq(item, q),
    render: (item: Requirement, i: number, onClose: () => void) => (
      <RequirementCard
        key={`s-${i}`}
        req={item}
        onClick={() => {
          setSelected(item);
          onClose();
        }}
        dense
      />
    ),
  };

  const handleDelete = async (req: Requirement) => {
    if (!window.confirm(`確定刪除此需求？\n\n${requirementTitle(req)}`)) return;
    await deleteRequirement(req.id);
    setSelected(null);
    reload();
  };

  return (
    <div className="w-full h-full flex flex-col bg-bg font-sans relative">
      <TopBar />
      <NavHeader
        active="requirements"
        onNav={onNav}
        onLogout={onLogout}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
        mobile
      />
      <MobileSearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        placeholder="搜尋需求內容、來源、負責人、JIRA、版本…"
        data={reqs}
        renderResult={renderResult}
      />
      {missing && !loading && !error ? missingDetail : selected ? (
        <main className="flex-1 overflow-y-auto px-3.5 pb-20 pt-3.5">
          <RequirementDetail
            req={selected}
            onBack={back}
            canManage={isManager}
            onEdit={() => setModal({ mode: 'edit', req: selected })}
            onDelete={() => handleDelete(selected)}
            dense
          />
        </main>
      ) : (
        <>
          <div
            className="bg-white px-3.5 py-2.5 flex items-center justify-between gap-2 flex-shrink-0"
            style={{ borderBottom: `1px solid ${T.border}` }}
          >
            <div className="overflow-x-auto no-scrollbar">
              <ViewTabs view={view} onView={setView} counts={counts} compact />
            </div>
            <button
              onClick={() => setModal({ mode: 'create' })}
              className="flex items-center gap-1 px-3 py-1.5 bg-primary text-white border-0 rounded-[8px] text-xs font-bold cursor-pointer whitespace-nowrap flex-shrink-0"
            >
              + 提出
            </button>
          </div>
          <main className="flex-1 overflow-y-auto px-3.5 pt-3 pb-20">
            {/* 篩選列：軟體、區域、急迫性對三個檢視都生效；進度與排序只用在「全部需求」 */}
            <div className="flex items-center gap-1.5 mb-3 flex-wrap">
              <select
                value={softwareF}
                onChange={(e) => setSoftwareF(e.target.value as SoftwareFilter)}
                aria-label="軟體"
                className={MOBILE_SELECT_CLS}
                style={{ border: `1px solid ${T.border}` }}
              >
                <option value="all">軟體：全部</option>
                {SOFTWARE_ORDER.map((s) => (
                  <option key={s} value={s}>
                    軟體：{softwareStyle[s].label}
                  </option>
                ))}
                <option value="unset">軟體：未指定</option>
              </select>
              <select value={regionF} aria-label="區域" className={MOBILE_SELECT_CLS}
                style={{ border: `1px solid ${T.border}` }}
                onChange={e => setRegionF(e.target.value as RegionFilter)}>
                <option value="all">區域：全部</option>
                {REGION_ORDER.map(r => <option key={r} value={r}>區域：{regionLabel[r]}</option>)}
                <option value="unset">區域：未指定</option>
              </select>
              <select value={priorityF} aria-label="急迫性" className={MOBILE_SELECT_CLS}
                onChange={e => setPriorityF(e.target.value as typeof priorityF)}>
                <option value="all">急迫性：全部</option>
                {PRIORITY_ORDER.map(p => <option key={p} value={p}>急迫性：{priStyle[p].label}</option>)}
              </select>
              {view === 'schedule' && <ShowDoneToggle checked={showDone} onChange={setShowDone} />}
              {view === 'all' && (
                <>
                  <select
                    value={statusF}
                    onChange={(e) => setStatusF(e.target.value as typeof statusF)}
                    aria-label="進度"
                    className={MOBILE_SELECT_CLS}
                    style={{ border: `1px solid ${T.border}` }}
                  >
                    <option value="all">進度：全部</option>
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        進度：{reqmtStatusStyle[s].label}
                      </option>
                    ))}
                    <option value="overdue">只看逾期</option>
                  </select>
                  <SortControl
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onKey={setSortKey}
                    onDir={setSortDir}
                    compact
                  />
                </>
              )}
            </div>
            {loading && <LoadingState />}
            {error && <ErrorState message={error} onRetry={reload} />}
            {!loading && !error && view === 'schedule' && (
              <RequirementSchedule reqs={scheduled} onSelect={setSelected} dense
                emptyHint={softwareF !== 'all' || regionF !== 'all' || priorityF !== 'all' ? '此篩選條件下沒有已排程的需求。' : undefined} />
            )}
            {!loading &&
              !error &&
              view === 'unscheduled' &&
              (unscheduled.length === 0 ? (
                <EmptyState title="沒有未排程的需求"
                  hint={softwareF !== 'all' || regionF !== 'all' || priorityF !== 'all' ? '此篩選條件下沒有資料。' : '處理中的需求都已排入行程表。'} />
              ) : (
                <>
                  <div className="text-[11px] text-text-muted mb-2.5">{UNSCHEDULED_NOTE}</div>
                  {unscheduled.map((req) => (
                    <RequirementCard
                      key={req.id}
                      req={req}
                      onClick={() => setSelected(req)}
                      onSchedule={
                        isManager ? () => setModal({ mode: 'edit', req, focusDue: true }) : undefined
                      }
                      dense
                    />
                  ))}
                </>
              ))}
            {!loading &&
              !error &&
              view === 'all' &&
              (allList.length === 0 ? (
                <EmptyState
                  title={reqs.length ? '沒有符合篩選條件的需求' : '目前沒有需求'}
                  hint={
                    !reqs.length ? '尚無需求資料。' : '此篩選下沒有資料。'
                  }
                />
              ) : (
                allList.map((req) => (
                  <RequirementCard key={req.id} req={req} onClick={() => setSelected(req)} dense />
                ))
              ))}
          </main>
        </>
      )}
      <SearchFAB onOpen={() => setSearchOpen(true)} />
      <MobileNav active="requirements" onNav={onNav} />

      {modal && (
        <RequirementFormModal
          mode={modal.mode}
          initial={modal.req}
          canManage={!!isManager}
          focusDue={modal.focusDue}
          onClose={() => setModal(null)}
          onSaved={(saved) => {
            if (modal.mode === 'create') setView(saved.due_date ? 'schedule' : 'unscheduled');
            setModal(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

export default function Requirements(props: Props) {
  const isMobile = useIsMobile();
  return isMobile ? <RequirementsMobile {...props} /> : <RequirementsDesktop {...props} />;
}
