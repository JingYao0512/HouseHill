import { RequirementIssues } from '../components/IssueLinks';
import { useRecordDetail } from '../hooks/useHashRoute';
import { useViewState } from '../hooks/useViewState';
import MissingDetail from '../components/MissingDetail';
import { useCallback, useEffect, useRef, useState, useMemo, type ReactNode } from 'react';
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
  deleteRequirement,
  fetchAiConfig,
  requirementPreview,
  requirementTitle,
  submitterLabel,
  type AiConfig,
  type Requirement,
} from '../api';
import { useApi } from '../hooks/useApi';
import { useNickname } from '../hooks/useNickname';
import type { PageId } from '../types';
import { useIsMobile } from '../hooks/useMediaQuery';
import RequirementSchedule, {
  todayStr,
  isActive,
  isOverdue,
  isScheduled,
  isUnscheduled,
  lateDays,
} from '../components/RequirementSchedule';
import RequirementOverview, { ScopeToggle, type OverviewScope } from '../components/RequirementOverview';
import RequirementFormModal from '../components/RequirementFormModal';
import { RequirementFollowUp, RequirementTrialDialog } from '../components/RequirementTrial';
import { PRIORITY_ORDER, REGION_ORDER, SOFTWARE_ORDER, STATUS_ORDER } from '../components/RequirementFields';

interface Props {
  onNav: (id: PageId) => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isManager?: boolean;
  onAdminClick?: () => void;
}

/** 清單、檢視與表單視窗由外層保管；手機轉向或調整視窗大小時，填到一半的內容不會消失 */
interface PageProps extends Props {
  list: ReturnType<typeof useApi<Requirement[]>>;
  view: View;
  setView: (view: View) => void;
  setModal: (modal: ModalState) => void;
  /** 開啟「提單成效」（manager+） */
  onTrial: () => void;
}

type SoftwareFilter = 'all' | Software | 'unset';
type RegionFilter = 'all' | Region | 'unset';
/** active＝未完成（未評估與進行中），和總覽的計算範圍相同 */
type StatusFilter = 'all' | 'active' | ReqStatus;

const formatDate = (iso: string) => (iso ? iso.slice(0, 10) : '');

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
        <span className="break-words min-w-0">提出者：{submitterLabel(req)}</span>
        {req.requester && <span>來源：{req.requester}</span>}
        {req.desired_date && <span>希望完成：{req.desired_date}</span>}
        {req.submitted_date && <span>提出：{req.submitted_date}</span>}
        {req.software_version && <span className="font-mono">軟體版本：{req.software_version}</span>}
        {req.target_version && <span className="font-mono">發布版本：{req.target_version}</span>}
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
        {req.completed_date && <span>完成：{req.completed_date}</span>}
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
        {canManage && <RequirementFollowUp key={`trial-${req.id}`} id={req.id} />}
        <div className={`grid gap-x-6 gap-y-2 ${dense ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <DetailRow label="需求來源">{req.requester}</DetailRow>
          <DetailRow label="提出日期">{req.submitted_date}</DetailRow>
          <DetailRow label="希望完成日">{req.desired_date}</DetailRow>
          <DetailRow label="急迫性">{pr.label}</DetailRow>
          <DetailRow label="軟體">{sw?.label}</DetailRow>
          <DetailRow label="軟體版本">{req.software_version}</DetailRow>
          <DetailRow label="區域">{regionOf(req.region)}</DetailRow>
        </div>
        <h3 className="text-[13px] font-bold text-text m-0 mt-4 mb-2 pt-3" style={{ borderTop: `1px solid ${T.borderLight}` }}>
          開發狀態
        </h3>
        <div className={`grid gap-x-6 gap-y-2 ${dense ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <DetailRow label="進度">{st.label}</DetailRow>
          <DetailRow label="負責人">{req.assignee}</DetailRow>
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
          <DetailRow label="完成日期">{req.completed_date}</DetailRow>
          <DetailRow label="發布版本">{req.target_version}</DetailRow>
          <DetailRow label="開發編號">{req.dev_id}</DetailRow>
        </div>
        <div
          className="mt-4 pt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] text-text-muted"
          style={{ borderTop: `1px solid ${T.borderLight}` }}
        >
          <span className="break-words min-w-0 text-[13px] text-text">提出者：{submitterLabel(req)}</span>
          <span>建立：{formatDate(req.created_at)}</span>
          <span>更新：{formatDate(req.updated_at)}</span>
        </div>
      </div>
    </div>
  );
}

// ── Shared list logic ────────────────────────────────────────────────

type ModalState = { mode: 'create' | 'edit'; req?: Requirement; focusDue?: boolean } | null;

function matchReq(r: Requirement, q: string) {
  const s = q.toLowerCase();
  return [r.title, r.content, r.id, r.requester, r.assignee, r.dev_id, r.target_version, r.software_version, regionOf(r.region)].some(
    (v) => !!v && v.toLowerCase().includes(s)
  );
}

const matchSoftware = (r: Requirement, f: SoftwareFilter) =>
  f === 'all' ? true : f === 'unset' ? !softwareOf(r.software) : r.software === f;

const matchRegion = (r: Requirement, f: RegionFilter) =>
  f === 'all' ? true : f === 'unset' ? !regionOf(r.region) : r.region === f;

const matchStatus = (r: Requirement, f: StatusFilter) =>
  f === 'all' ? true : f === 'active' ? isActive(r) : r.status === f;

// ── Sorting ──────────────────────────────────────────────────────────

type SortKey = 'software' | 'region' | 'priority' | 'desired' | 'due' | 'submitted' | 'updated';
type SortDir = 'asc' | 'desc';
interface SortState { key: SortKey; dir: SortDir }

const SORT_LABEL: Record<SortKey, string> = {
  software: '產品',
  region: '區域',
  priority: '急迫性',
  desired: '希望完成日',
  due: '預計完成日',
  submitted: '提出日期',
  updated: '更新日期',
};
const SORT_KEYS = Object.keys(SORT_LABEL) as SortKey[];
/** 未排程的需求都沒有預計完成日，不提供這個排序 */
const UNSCHEDULED_SORT_KEYS = SORT_KEYS.filter((k) => k !== 'due');

// 換欄位時的起始方向：急迫性先看高的、完成日先看早的、其餘日期先看新的
const FIRST_DIR: Record<SortKey, SortDir> = {
  software: 'asc', region: 'asc', priority: 'desc', desired: 'asc', due: 'asc', submitted: 'desc', updated: 'desc',
};

// 產品、區域依左側篩選的順序；急迫性由低到高
const RANKS: Partial<Record<SortKey, readonly string[]>> = {
  software: SOFTWARE_ORDER,
  region: REGION_ORDER,
  priority: [...PRIORITY_ORDER].reverse(),
};

/** 「第一個 → 最後一個」，例如 Human → Viewer */
const ends = (names: string[]): Record<SortDir, string> => {
  const [first, last] = [names[0], names[names.length - 1]];
  return { asc: `${first} → ${last}`, desc: `${last} → ${first}` };
};
const DIR_LABEL: Record<SortKey, Record<SortDir, string>> = {
  software: ends(SOFTWARE_ORDER.map((s) => softwareStyle[s].label)),
  region: ends(REGION_ORDER.map((r) => regionLabel[r])),
  priority: { asc: '低 → 高', desc: '高 → 低' },
  desired: { asc: '早 → 晚', desc: '晚 → 早' },
  due: { asc: '早 → 晚', desc: '晚 → 早' },
  submitted: { asc: '舊 → 新', desc: '新 → 舊' },
  updated: { asc: '舊 → 新', desc: '新 → 舊' },
};

/** 排序值；空字串代表未填或未指定 */
function sortValue(r: Requirement, key: SortKey): string {
  const field = { software: r.software, region: r.region, priority: r.priority, desired: r.desired_date,
    due: r.due_date, submitted: r.submitted_date, updated: r.updated_at }[key] || '';
  const ranks = RANKS[key];
  if (!ranks) return field; // 日期為 YYYY-MM-DD、updated_at 為 ISO 8601，皆可字典序比較
  const rank = ranks.indexOf(field);
  return rank < 0 ? '' : String(rank);
}

/** 依欄位排序；未填的一律排最後，不受方向影響。同值時保留傳入的順序。 */
function sortReqs(list: Requirement[], { key, dir }: SortState): Requirement[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const av = sortValue(a, key);
    const bv = sortValue(b, key);
    if (!av || !bv) return Number(!av) - Number(!bv);
    return av.localeCompare(bv) * sign;
  });
}

const byUpdated = (a: Requirement, b: Requirement) => (b.updated_at || '').localeCompare(a.updated_at || '');

/** 欄位標題與下拉選單共用的排序狀態：選同一欄反轉方向，換欄位用該欄的起始方向 */
function useSort(name: string, initial: SortKey) {
  const [sort, setSort] = useViewState<SortState>(name, { key: initial, dir: FIRST_DIR[initial] });
  const onSort = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key !== key ? FIRST_DIR[key] : s.dir === 'asc' ? 'desc' : 'asc' }));
  return [sort, onSort] as const;
}

function SortControl({
  sort,
  onSort,
  keys = SORT_KEYS,
  compact = false,
}: {
  sort: SortState;
  onSort: (key: SortKey) => void;
  keys?: SortKey[];
  compact?: boolean;
}) {
  const size = compact ? 'text-[11px]' : 'text-xs';
  return (
    <div className="flex items-center gap-1.5">
      <select
        value={sort.key}
        onChange={(e) => onSort(e.target.value as SortKey)}
        aria-label="排序依據"
        className={`${size} font-semibold text-text-sec rounded-[6px] bg-white outline-none cursor-pointer ${
          compact ? 'px-1.5 py-1' : 'px-2 py-1'
        }`}
        style={{ border: `1px solid ${T.border}` }}
      >
        {keys.map((k) => (
          <option key={k} value={k}>
            排序：{SORT_LABEL[k]}
          </option>
        ))}
      </select>
      <button
        onClick={() => onSort(sort.key)}
        title="切換排序方向"
        className={`${size} font-semibold text-text-sec rounded-[6px] bg-white cursor-pointer whitespace-nowrap ${
          compact ? 'px-1.5 py-1' : 'px-2 py-1'
        }`}
        style={{ border: `1px solid ${T.border}` }}
      >
        {sort.dir === 'desc' ? '↓' : '↑'} {DIR_LABEL[sort.key][sort.dir]}
      </button>
    </div>
  );
}

// ── Views：總覽 / 行程表 / 未排程 / 全部 / 停止 / 無法執行 ───────────────────

/** 單一清單的檢視；停止與無法執行直接用進度值當檢視名稱 */
type ListView = 'all' | 'on-hold' | 'rejected';
type View = 'overview' | 'schedule' | 'unscheduled' | ListView;
const isListView = (v: View): v is ListView => v === 'all' || v === 'on-hold' || v === 'rejected';
/** 分頁上的筆數；總覽不顯示 */
type ViewCounts = Record<Exclude<View, 'overview'>, number>;

const VIEW_LABEL: Record<View, string> = {
  overview: '總覽',
  schedule: '行程表',
  unscheduled: '未排程',
  all: '全部需求',
  'on-hold': reqmtStatusStyle['on-hold'].label,
  rejected: reqmtStatusStyle.rejected.label,
};
const VIEWS = Object.keys(VIEW_LABEL) as View[];

/** 未排程清單的基本順序：急迫性高 → 低，其次希望完成日早的在前（未填排最後），再其次最近更新 */
const sortUnscheduled = (list: Requirement[]) =>
  sortReqs(sortReqs([...list].sort(byUpdated), { key: 'desired', dir: 'asc' }), { key: 'priority', dir: 'desc' });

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

const TABLE_COLUMNS: [label: string, key?: SortKey][] = [
  ['需求摘要'], ['需求來源'], ['產品', 'software'], ['區域', 'region'], ['急迫性', 'priority'], ['負責人'],
  ['希望完成日', 'desired'], ['預計完成日', 'due'], ['進度'],
];

/** 可排序的欄位標題：目前排序的欄顯示 ↑ 或 ↓，其餘以淡色 ↑↓ 表示可以點選 */
function SortHeader({ label, sortKey, sort, onSort }: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
}) {
  const active = sort.key === sortKey;
  const next = active ? (sort.dir === 'asc' ? 'desc' : 'asc') : FIRST_DIR[sortKey];
  return (
    <th className="p-0" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`依${label}排序：${DIR_LABEL[sortKey][next]}`}
        className="w-full flex items-center gap-1 py-3 px-2 font-bold text-left bg-transparent border-0 cursor-pointer hover:text-accent"
        style={{ color: active ? T.accent : 'inherit' }}
      >
        {label}
        <span aria-hidden className="w-[18px] text-[11px]" style={{ color: active ? T.accent : T.textMuted }}>
          {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↑↓'}
        </span>
      </button>
    </th>
  );
}

function RequirementTable({ rows, sort, onSort, sortKeys = SORT_KEYS, onSelect, onSchedule }: {
  rows: Requirement[];
  sort: SortState;
  onSort: (key: SortKey) => void;
  sortKeys?: SortKey[];
  onSelect: (req: Requirement) => void;
  onSchedule?: (req: Requirement) => void;
}) {
  return (
    <div className="overflow-x-auto bg-white border border-border rounded-xl">
      <table className="text-xs w-full whitespace-nowrap text-left" aria-label="需求列表">
        <thead className="bg-slate-100 text-text-sec">
          <tr>
            {TABLE_COLUMNS.map(([label, key]) => key && sortKeys.includes(key)
              ? <SortHeader key={label} label={label} sortKey={key} sort={sort} onSort={onSort} />
              : <th className="py-3 px-2" key={label}>{label}</th>)}
            {onSchedule && <th className="py-3 px-2">操作</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(req => {
            const status = reqmtStatusOf(req.status);
            const priority = priStyle[req.priority] ?? priStyle.medium;
            return <tr key={req.id} onClick={() => onSelect(req)}
              className="border-t border-border cursor-pointer hover:bg-blue-50 [&>td]:p-2">
              <td className="min-w-[180px] max-w-[220px] min-[1400px]:max-w-[340px]">
                <button className="block w-full text-left text-[13px] font-semibold text-text truncate hover:underline"
                  title={req.content}>{requirementTitle(req)}</button>
                {req.dev_id && <span className="text-text-muted">{req.dev_id}</span>}
              </td>
              <td className="truncate max-w-[140px]" title={req.requester}>{req.requester || '—'}</td>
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
  counts: ViewCounts;
  compact?: boolean;
}) {
  // 手機放不下所有分頁，列可以左右滑動；選中的分頁要留在看得見的位置
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // 要用大括號：新版 Chrome 的 scrollIntoView 回傳 Promise，直接回傳會被 React 當成清理函式而整頁出錯
    activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [view]);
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
            ref={active ? activeRef : undefined}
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
            {v !== 'overview' && (
              <span
                className="ml-1.5 text-[11px] font-bold"
                style={{ color: active ? T.accent : T.textMuted }}
              >
                {counts[v]}
              </span>
            )}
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

/** 從總覽切到清單時從頭看起 */
const scrollToTop = () => {
  const main = document.querySelector('main');
  if (main) main.scrollTop = 0;
};

const UNSCHEDULED_NOTE = '急迫性相同時，希望完成日較早的在前。已停止的項目在「停止」分頁。';

// ── Desktop ──────────────────────────────────────────────────────────

function RequirementsDesktop({
  onNav, onLogout, isAdmin, isManager, onAdminClick, list, view, setView, setModal, onTrial,
}: PageProps) {
  const [showDone, setShowDone] = useViewState('showDone', false);
  const [statusF, setStatusF] = useViewState<StatusFilter>('status', 'all');
  const [scope, setScope] = useViewState<OverviewScope>('overviewScope', 'active');
  const [priorityF, setPriorityF] = useViewState<'all' | Priority>('priority', 'all');
  const [softwareF, setSoftwareF] = useViewState<SoftwareFilter>('software', 'all');
  const [regionF, setRegionF] = useViewState<RegionFilter>('region', 'all');
  const [overdueOnly, setOverdueOnly] = useViewState('overdue', false);
  const [query, setQuery] = useViewState('query', '');
  const [sort, onSort] = useSort('sort', 'updated');
  const [waitingSort, onWaitingSort] = useSort('unscheduledSort', 'priority');
  const { data, loading, error, reload } = list;
  const reqs = data ?? [];
  const { selected, setSelected, back, missing } = useRecordDetail('requirements', reqs);
  const missingDetail = <MissingDetail name="需求" back={back} />;

  const [layout, setLayout] = usePreference('layout', ['表格', '卡片'] as const, '表格');
  const [owner, setOwner] = useViewState('owner', 'all');
  const nickname = useNickname();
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

  // 軟體／區域／急迫性／搜尋對所有檢視都生效；進度與「只看逾期」只用在「全部需求」
  // 總覽要同時看到每個區域，所以區域另外篩選
  const anyRegion = useMemo(() => {
    let list = reqs;
    if (owner === 'mine') list = list.filter(r => r.created_by === auth.getUsername());
    if (owner === 'unassigned') list = list.filter(r => !r.assignee);
    // 名單填的是姓名，對應到自己的暱稱或帳號
    if (owner === 'assigned') list = list.filter(r => !!r.assignee && [auth.getUsername(), nickname].includes(r.assignee));
    if (priorityF !== 'all') list = list.filter((r) => r.priority === priorityF);
    if (softwareF !== 'all') list = list.filter((r) => matchSoftware(r, softwareF));
    const q = query.trim();
    if (q) list = list.filter((r) => matchReq(r, q));
    return list;
  }, [reqs, priorityF, softwareF, query, owner, nickname]);
  const base = useMemo(() => anyRegion.filter((r) => matchRegion(r, regionF)), [anyRegion, regionF]);

  const scheduled = useMemo(
    () => base.filter((r) => isScheduled(r) && (showDone || r.status !== 'done')),
    [base, showDone]
  );
  const unscheduled = useMemo(
    () => sortReqs(sortUnscheduled(base.filter(isUnscheduled)), waitingSort),
    [base, waitingSort]
  );
  const lists = useMemo((): Record<ListView, Requirement[]> => {
    const today = todayStr();
    let list = base;
    list = list.filter((r) => matchStatus(r, statusF));
    if (overdueOnly) list = list.filter((r) => isOverdue(r, today));
    const sorted = (items: Requirement[]) => sortReqs([...items].sort(byUpdated), sort);
    return {
      all: sorted(list),
      'on-hold': sorted(base.filter((r) => r.status === 'on-hold')),
      rejected: sorted(base.filter((r) => r.status === 'rejected')),
    };
  }, [base, statusF, overdueOnly, sort]);

  const counts: ViewCounts = {
    schedule: scheduled.length,
    unscheduled: unscheduled.length,
    all: lists.all.length,
    'on-hold': lists['on-hold'].length,
    rejected: lists.rejected.length,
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

  // 總覽只算未完成時，左側的筆數也跟著只算未完成
  const counted = view === 'overview' && scope === 'active' ? reqs.filter(isActive) : reqs;
  const count = (n: number) => <span className="text-[11px] text-text-muted">{n}</span>;
  const tally = (match: (r: Requirement) => boolean) => count(counted.filter(match).length);
  const showRegion = () => {
    setStatusF(scope);
    setOverdueOnly(false);
    setView('all');
    scrollToTop();
  };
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
        {isManager && (
          <button
            onClick={onTrial}
            className="ml-auto px-3 py-[7px] bg-white text-text-sec border border-border rounded-[8px] text-[13px] font-semibold cursor-pointer"
          >
            提單成效
          </button>
        )}
        <button
          onClick={() => setModal({ mode: 'create' })}
          className={`${isManager ? '' : 'ml-auto '}flex items-center gap-1.5 px-4 py-[7px] bg-primary text-white border-0 rounded-[8px] text-[13px] font-bold cursor-pointer`}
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
              trailing={tally((r) => r.software === s)}
            >
              {softwareStyle[s].label}
            </SidebarItem>
          ))}
          {unsetCount > 0 && (
            <SidebarItem
              active={softwareF === 'unset'}
              onClick={() => setSoftwareF('unset')}
              trailing={tally((r) => !softwareOf(r.software))}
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
              trailing={tally((x) => x.region === r)}
            >
              {regionLabel[r]}
            </SidebarItem>
          ))}
          {noRegionCount > 0 && (
            <SidebarItem
              active={regionF === 'unset'}
              onClick={() => setRegionF('unset')}
              trailing={tally((r) => !regionOf(r.region))}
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
              <SidebarItem active={statusF === 'active'} onClick={() => setStatusF('active')}>
                未完成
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
                    {view === 'overview' && <ScopeToggle scope={scope} onScope={setScope} />}
                    {(view === 'unscheduled' || isListView(view)) && <div className="inline-flex rounded-lg bg-slate-100 p-1">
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
                    {isListView(view) && <SortControl sort={sort} onSort={onSort} />}
                    {view === 'unscheduled' && (
                      <SortControl sort={waitingSort} onSort={onWaitingSort} keys={UNSCHEDULED_SORT_KEYS} />
                    )}
                  </div>
                </div>

                {view === 'overview' && (
                  <RequirementOverview reqs={anyRegion} scope={scope} region={regionF} onRegion={setRegionF}
                    onSelect={setSelected} onShowAll={showRegion} />
                )}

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
                        sort={waitingSort} onSort={onWaitingSort} sortKeys={UNSCHEDULED_SORT_KEYS}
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

                {isListView(view) &&
                  (lists[view].length === 0 ? (
                    view !== 'all' ? (
                      <EmptyState
                        title={`沒有${VIEW_LABEL[view]}的需求`}
                        hint={filtering ? '此篩選條件下沒有資料。' : `進度改為「${VIEW_LABEL[view]}」的需求會出現在這裡。`}
                      />
                    ) : (
                      <EmptyState
                        title={reqs.length ? '沒有符合篩選條件的需求' : '目前沒有需求'}
                        hint={reqs.length ? '請調整篩選條件或關鍵字。' : '可由右上角「提出需求」開始。'}
                      />
                    )
                  ) : (
                    layout === '表格' ? <RequirementTable rows={lists[view]} onSelect={setSelected} sort={sort} onSort={onSort} /> :
                    lists[view].map((req) => (
                      <RequirementCard key={req.id} req={req} onClick={() => setSelected(req)} />
                    ))
                  ))}
              </>
            )
          )}
        </main>
      </div>
    </div>
  );
}

// ── Mobile ───────────────────────────────────────────────────────────

const MOBILE_SELECT_CLS =
  'text-[11px] font-semibold text-text-sec rounded-[6px] bg-white outline-none cursor-pointer px-1.5 py-1';

function RequirementsMobile({
  onNav, onLogout, isAdmin, isManager, onAdminClick, list, view, setView, setModal, onTrial,
}: PageProps) {
  const [showDone, setShowDone] = useViewState('showDone', false);
  const [statusF, setStatusF] = useViewState<StatusFilter | 'overdue'>('mobileStatus', 'all');
  const [scope, setScope] = useViewState<OverviewScope>('overviewScope', 'active');
  const [softwareF, setSoftwareF] = useViewState<SoftwareFilter>('software', 'all');
  const [regionF, setRegionF] = useViewState<RegionFilter>('region', 'all');
  const [sort, onSort] = useSort('sort', 'updated');
  const [waitingSort, onWaitingSort] = useSort('unscheduledSort', 'priority');
  const [priorityF, setPriorityF] = useViewState<'all' | Priority>('priority', 'all');
  const [searchOpen, setSearchOpen] = useState(false);
  const { data, loading, error, reload } = list;
  const reqs = data ?? [];
  const { selected, setSelected, back, missing } = useRecordDetail('requirements', reqs);
  const missingDetail = <MissingDetail name="需求" back={back} />;

  // 總覽要同時看到每個區域，所以區域另外篩選
  const anyRegion = useMemo(
    () => reqs.filter(r => matchSoftware(r, softwareF) && (priorityF === 'all' || priorityF === r.priority)),
    [reqs, softwareF, priorityF]
  );
  const base = useMemo(() => anyRegion.filter(r => matchRegion(r, regionF)), [anyRegion, regionF]);
  const scheduled = useMemo(
    () => base.filter((r) => isScheduled(r) && (showDone || r.status !== 'done')),
    [base, showDone]
  );
  const unscheduled = useMemo(
    () => sortReqs(sortUnscheduled(base.filter(isUnscheduled)), waitingSort),
    [base, waitingSort]
  );
  const lists = useMemo((): Record<ListView, Requirement[]> => {
    const today = todayStr();
    let list = base;
    if (statusF === 'overdue') list = list.filter((r) => isOverdue(r, today));
    else list = list.filter((r) => matchStatus(r, statusF));
    const sorted = (items: Requirement[]) => sortReqs([...items].sort(byUpdated), sort);
    return {
      all: sorted(list),
      'on-hold': sorted(base.filter((r) => r.status === 'on-hold')),
      rejected: sorted(base.filter((r) => r.status === 'rejected')),
    };
  }, [base, statusF, sort]);

  const counts: ViewCounts = {
    schedule: scheduled.length,
    unscheduled: unscheduled.length,
    all: lists.all.length,
    'on-hold': lists['on-hold'].length,
    rejected: lists.rejected.length,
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
            {/* 篩選列：軟體、區域、急迫性對所有檢視都生效；進度只用在「全部需求」 */}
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
              {isManager && (
                <button onClick={onTrial} className={MOBILE_SELECT_CLS} style={{ border: `1px solid ${T.border}` }}>
                  提單成效
                </button>
              )}
              {view === 'overview' && <ScopeToggle scope={scope} onScope={setScope} />}
              {view === 'schedule' && <ShowDoneToggle checked={showDone} onChange={setShowDone} />}
              {view === 'all' && (
                <select
                  value={statusF}
                  onChange={(e) => setStatusF(e.target.value as typeof statusF)}
                  aria-label="進度"
                  className={MOBILE_SELECT_CLS}
                  style={{ border: `1px solid ${T.border}` }}
                >
                  <option value="all">進度：全部</option>
                  <option value="active">進度：未完成</option>
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>
                      進度：{reqmtStatusStyle[s].label}
                    </option>
                  ))}
                  <option value="overdue">只看逾期</option>
                </select>
              )}
              {isListView(view) && <SortControl sort={sort} onSort={onSort} compact />}
              {view === 'unscheduled' && (
                <SortControl sort={waitingSort} onSort={onWaitingSort} keys={UNSCHEDULED_SORT_KEYS} compact />
              )}
            </div>
            {loading && <LoadingState />}
            {error && <ErrorState message={error} onRetry={reload} />}
            {!loading && !error && view === 'overview' && (
              <RequirementOverview reqs={anyRegion} scope={scope} region={regionF} onRegion={setRegionF}
                onSelect={setSelected} dense
                onShowAll={() => {
                  setStatusF(scope);
                  setView('all');
                  scrollToTop();
                }} />
            )}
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
              isListView(view) &&
              (lists[view].length === 0 ? (
                view !== 'all' ? (
                  <EmptyState title={`沒有${VIEW_LABEL[view]}的需求`}
                    hint={softwareF !== 'all' || regionF !== 'all' || priorityF !== 'all' ? '此篩選條件下沒有資料。' : `進度改為「${VIEW_LABEL[view]}」的需求會出現在這裡。`} />
                ) : (
                  <EmptyState
                    title={reqs.length ? '沒有符合篩選條件的需求' : '目前沒有需求'}
                    hint={
                      !reqs.length ? '尚無需求資料。' : '此篩選下沒有資料。'
                    }
                  />
                )
              ) : (
                lists[view].map((req) => (
                  <RequirementCard key={req.id} req={req} onClick={() => setSelected(req)} dense />
                ))
              ))}
          </main>
        </>
      )}
      <SearchFAB onOpen={() => setSearchOpen(true)} />
      <MobileNav active="requirements" onNav={onNav} />
    </div>
  );
}

export default function Requirements(props: Props) {
  const isMobile = useIsMobile();
  const list = useApi<Requirement[]>((signal) => fetchRequirements({}, signal), []);
  const [view, setView] = useRequirementView(list.data ?? []);
  const [modal, setModal] = useState<ModalState>(null);
  // 清單載入成功（登入有效）後才讀 AI 設定；讀不到（含舊版後端）就只提供原本的手動表單
  const ready = list.data !== null;
  const ai = useApi<AiConfig | null>(
    (signal) => (ready ? fetchAiConfig(signal) : Promise.resolve(null)),
    [ready]
  );
  const closeModal = useCallback(() => setModal(null), []);
  const [trialOpen, setTrialOpen] = useState(false);
  const Page = isMobile ? RequirementsMobile : RequirementsDesktop;
  return (
    <>
      <Page {...props} list={list} view={view} setView={setView} setModal={setModal} onTrial={() => setTrialOpen(true)} />
      {trialOpen && <RequirementTrialDialog onClose={() => setTrialOpen(false)} />}
      {modal && (
        <RequirementFormModal
          mode={modal.mode}
          initial={modal.req}
          canManage={!!(modal.mode === 'create' ? props.isAdmin : props.isManager)}
          focusDue={modal.focusDue}
          ai={ai.data}
          onAiRefused={ai.reload}
          onClose={closeModal}
          onRefresh={list.reload}
          onSaved={(saved) => {
            if (modal.mode === 'create') setView(saved.due_date ? 'schedule' : 'unscheduled');
            closeModal();
            list.reload();
          }}
        />
      )}
    </>
  );
}
