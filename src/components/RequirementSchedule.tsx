import { useMemo, useRef } from 'react';
import { Badge } from './Badge';
import { EmptyState } from './States';
import { T, regionOf, reqmtStatusOf, softwareOf, priStyle } from '../tokens';
import { requirementPreview, requirementTitle, submitterLabel, type Requirement } from '../api';

// ── 日期與排程判斷（需求頁共用）──────────────────────────────────────

/** 本地日期 YYYY-MM-DD（不用 toISOString，避免 UTC 時差跨日） */
export function todayStr() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 還在處理中的需求（未評估／進行中／停止）；已完成與無法執行不算 */
export const isOpen = (r: Requirement) => r.status !== 'done' && r.status !== 'rejected';

/** 未完成：未評估或進行中；停止的不算 */
export const isActive = (r: Requirement) => isOpen(r) && r.status !== 'on-hold';

/** 已排程：開發端填了預計完成日（無法執行的不列入） */
export const isScheduled = (r: Requirement) => !!r.due_date && r.status !== 'rejected';

/** 未排程：還在處理中，但尚未評估出預計完成日 */
export const isUnscheduled = (r: Requirement) => !r.due_date && isActive(r);

/** 逾期：有預計完成日、已過期，且仍在「未評估／進行中」 */
export function isOverdue(r: Requirement, today = todayStr()) {
  return (
    !!r.due_date &&
    r.due_date < today &&
    (r.status === 'pending' || r.status === 'in-progress')
  );
}

const DAY_MS = 86_400_000;
const utc = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
/** b − a 的天數（皆為 YYYY-MM-DD） */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS);

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const weekdayOf = (ymd: string) => WEEKDAY[new Date(utc(ymd)).getUTCDay()];
const shortDate = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

/** 預計完成日比希望完成日晚幾天（≤0 或缺任一日期回 0） */
export function lateDays(r: Requirement) {
  if (!r.due_date || !r.desired_date) return 0;
  return Math.max(0, daysBetween(r.desired_date, r.due_date));
}

// ── 分組 ─────────────────────────────────────────────────────────────

interface Group {
  key: string; // 'overdue' 或 'YYYY-MM'
  label: string;
  short: string;
  overdue: boolean;
  items: Requirement[];
}

function buildGroups(reqs: Requirement[], today: string): Group[] {
  const overdue: Requirement[] = [];
  const months = new Map<string, Requirement[]>();
  for (const r of reqs) {
    if (isOverdue(r, today)) {
      overdue.push(r);
      continue;
    }
    const k = r.due_date.slice(0, 7);
    const list = months.get(k);
    if (list) list.push(r);
    else months.set(k, [r]);
  }
  const byDue = (a: Requirement, b: Requirement) => a.due_date.localeCompare(b.due_date);
  const thisYear = today.slice(0, 4);
  const groups: Group[] = [];
  if (overdue.length) {
    groups.push({
      key: 'overdue',
      label: '已逾期',
      short: '逾期',
      overdue: true,
      items: overdue.sort(byDue),
    });
  }
  for (const k of [...months.keys()].sort()) {
    const y = k.slice(0, 4);
    const m = Number(k.slice(5, 7));
    groups.push({
      key: k,
      label: `${y} 年 ${m} 月`,
      short: y === thisYear ? `${m} 月` : `${y}/${m}`,
      overdue: false,
      items: months.get(k)!.sort(byDue),
    });
  }
  return groups;
}

// ── 單列 ─────────────────────────────────────────────────────────────

function Countdown({ req, today }: { req: Requirement; today: string }) {
  if (req.status === 'done') {
    return <span style={{ color: T.green }}>✓ 已完成</span>;
  }
  if (req.status === 'on-hold') {
    return <span style={{ color: T.textMuted }}>已停止</span>;
  }
  const n = daysBetween(today, req.due_date);
  if (n < 0) return <span style={{ color: T.red }}>逾期 {-n} 天</span>;
  if (n === 0) return <span style={{ color: T.amber }}>今天到期</span>;
  return <span style={{ color: n <= 7 ? T.amber : T.textSec }}>還有 {n} 天</span>;
}

function ScheduleRow({
  req,
  today,
  overdue,
  dense,
  onClick,
}: {
  req: Requirement;
  today: string;
  overdue: boolean;
  dense: boolean;
  onClick: () => void;
}) {
  const st = reqmtStatusOf(req.status);
  const pr = priStyle[req.priority] ?? priStyle.medium;
  const sw = softwareOf(req.software);
  const late = lateDays(req);
  const muted = req.status === 'done' || req.status === 'on-hold';
  const dotColor = overdue ? T.red : req.status === 'done' ? T.green : pr.color;

  return (
    <div className="relative flex gap-3" style={{ paddingLeft: dense ? 18 : 22 }}>
      {/* 時間軸上的節點 */}
      <span
        className="absolute rounded-full"
        style={{
          left: 0,
          top: 20,
          width: 11,
          height: 11,
          background: 'white',
          border: `3px solid ${dotColor}`,
        }}
      />
      <button
        type="button"
        onClick={onClick}
        className="flex-1 min-w-0 flex items-stretch gap-3 text-left bg-white cursor-pointer transition-all duration-150 hover:shadow-md"
        style={{
          border: `1px solid ${overdue ? T.redBorder : T.border}`,
          borderRadius: dense ? 8 : 12,
          padding: dense ? '10px 12px' : '12px 16px',
          marginBottom: 8,
          boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
          opacity: muted ? 0.7 : 1,
        }}
      >
        {/* 預計完成日 */}
        <div
          className="flex flex-col items-center justify-center flex-shrink-0 rounded-[8px]"
          style={{
            width: dense ? 50 : 58,
            background: overdue ? T.redBg : T.bg,
            border: `1px solid ${overdue ? T.redBorder : T.borderLight}`,
            padding: '4px 0',
          }}
        >
          <span
            className={`${dense ? 'text-[15px]' : 'text-[17px]'} font-extrabold leading-tight`}
            style={{ color: overdue ? T.red : T.text }}
          >
            {shortDate(req.due_date)}
          </span>
          <span className="text-[10px] text-text-muted">週{weekdayOf(req.due_date)}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="flex-1 min-w-0 text-sm font-semibold text-text truncate">
              {requirementTitle(req)}
            </span>
            <span className="text-xs font-bold whitespace-nowrap">
              <Countdown req={req} today={today} />
            </span>
          </div>
          {requirementPreview(req) && (
            <div className="text-xs text-text-sec leading-[1.6] mb-1.5 line-clamp-2 break-words">
              {requirementPreview(req)}
            </div>
          )}
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-text-muted">
            {sw && (
              <Badge color={sw.color} bg={sw.bg} border={sw.border} size="sm">
                {sw.label}
              </Badge>
            )}
            {regionOf(req.region) && (
              <Badge color={T.textSec} bg={T.bg} border={T.border} size="sm">
                {regionOf(req.region)}
              </Badge>
            )}
            <Badge color={pr.color} bg={pr.bg} border={pr.border} size="sm">
              {pr.label}
            </Badge>
            <Badge color={st.color} bg={st.bg} border={st.border} size="sm">
              {st.label}
            </Badge>
            <span className="break-words min-w-0">提出者：{submitterLabel(req)}</span>
            {req.requester && <span>來源：{req.requester}</span>}
            {req.assignee && <span>負責：{req.assignee}</span>}
            {req.target_version && <span className="font-mono">發布版本：{req.target_version}</span>}
            {req.completed_date && <span>完成：{req.completed_date}</span>}
            {req.desired_date &&
              (late > 0 ? (
                <span className="font-semibold" style={{ color: T.amber }}>
                  比希望日（{shortDate(req.desired_date)}）晚 {late} 天
                </span>
              ) : (
                <span>希望：{shortDate(req.desired_date)}</span>
              ))}
          </div>
        </div>
      </button>
    </div>
  );
}

// ── 行程表 ───────────────────────────────────────────────────────────

/**
 * 行程表：把「已排程」的需求依預計完成日排在時間軸上，逾期的集中在最上面，
 * 其餘按月份分組。上方的月份列可點選跳到該月。
 */
export default function RequirementSchedule({
  reqs,
  onSelect,
  dense = false,
  emptyHint,
}: {
  /** 已排程（有預計完成日）的需求 */
  reqs: Requirement[];
  onSelect: (req: Requirement) => void;
  dense?: boolean;
  emptyHint?: string;
}) {
  const today = todayStr();
  const groups = useMemo(() => buildGroups(reqs, today), [reqs, today]);
  const refs = useRef<Record<string, HTMLElement | null>>({});

  if (groups.length === 0) {
    return (
      <EmptyState
        title="行程表上還沒有需求"
        hint={emptyHint ?? '需求評估出預計完成日後，就會出現在這裡。'}
      />
    );
  }

  const max = Math.max(...groups.map((g) => g.items.length));

  return (
    <div>
      {/* 月份概覽：每月幾件，點選跳到該月 */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 mb-4">
        {groups.map((g) => {
          const color = g.overdue ? T.red : T.accent;
          return (
            <button
              key={g.key}
              type="button"
              onClick={() =>
                refs.current[g.key]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="flex-shrink-0 bg-white rounded-[8px] cursor-pointer text-left"
              style={{
                border: `1px solid ${g.overdue ? T.redBorder : T.border}`,
                padding: '6px 10px',
                minWidth: dense ? 68 : 84,
              }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color: g.overdue ? T.red : T.textSec }}>
                  {g.short}
                </span>
                <span className="text-sm font-extrabold" style={{ color: g.overdue ? T.red : T.text }}>
                  {g.items.length}
                </span>
              </div>
              <div className="h-1 rounded-full mt-1.5" style={{ background: T.borderLight }}>
                <div
                  className="h-1 rounded-full"
                  style={{ width: `${(g.items.length / max) * 100}%`, background: color }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {groups.map((g) => (
        <section
          key={g.key}
          ref={(el) => {
            refs.current[g.key] = el;
          }}
          className="mb-5"
          style={{ scrollMarginTop: 8 }}
        >
          <div className="flex items-center gap-2 mb-2.5">
            <span
              className="text-[13px] font-bold"
              style={{ color: g.overdue ? T.red : T.text }}
            >
              {g.label}
            </span>
            <span className="text-[11px] text-text-muted">{g.items.length} 件</span>
            <span className="flex-1 h-px" style={{ background: g.overdue ? T.redBorder : T.border }} />
          </div>
          <div className="relative">
            {/* 時間軸直線 */}
            <span
              className="absolute"
              style={{
                left: 5,
                top: 0,
                bottom: 8,
                width: 1,
                background: g.overdue ? T.redBorder : T.border,
              }}
            />
            {g.items.map((r) => (
              <ScheduleRow
                key={r.id}
                req={r}
                today={today}
                overdue={g.overdue}
                dense={dense}
                onClick={() => onSelect(r)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
