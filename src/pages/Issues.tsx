import { IssueWorkflow } from '../components/IssueWorkflow';
import { ConfigReferences } from '../components/ConfigReferences';
import { hrefFor, useRecordDetail } from '../hooks/useHashRoute';
import { useViewState } from '../hooks/useViewState';
import MissingDetail from '../components/MissingDetail';
import { useEffect, useState, useMemo } from 'react';
import { TopBar } from '../components/TopBar';
import { NavHeader } from '../components/NavHeader';
import { MobileNav } from '../components/MobileNav';
import { SearchFAB } from '../components/SearchFAB';
import { MobileSearchOverlay } from '../components/MobileSearchOverlay';
import { SidebarLabel, SidebarItem } from '../components/Sidebar';
import { LoadingState, EmptyState, ErrorState } from '../components/States';
import { Badge } from '../components/Badge';
import { T, sevStyle, statStyle, type Severity, type IssueStatus } from '../tokens';
import {
  fetchIssues,
  auth,
  addIssueComment,
  fetchIssueAttachments,
  deleteIssueAttachment,
  fetchIssueAttachment,
  ApiError,
  type Issue,
  type IssueAttachment,
} from '../api';
import { useApi } from '../hooks/useApi';
import type { PageId } from '../types';
import { useIsMobile } from '../hooks/useMediaQuery';

const MONO = "'JetBrains Mono',monospace";

interface Props {
  onNav: (id: PageId) => void;
  onCreate: () => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  isManager?: boolean;
  onAdminClick?: () => void;
}

type Filter = 'all' | IssueStatus;
type ViewMode = 'card' | 'grid' | 'list';

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: 'card', label: '卡片' },
  { id: 'grid', label: '方格' },
  { id: 'list', label: '列表' },
];

const formatDate = (iso: string) => (iso ? iso.slice(0, 10) : '');
const shortId = (id: string) => id.slice(0, 8);
const clamp = (n: number) =>
  ({
    display: '-webkit-box',
    WebkitLineClamp: n,
    WebkitBoxOrient: 'vertical' as const,
    overflow: 'hidden',
  }) as React.CSSProperties;

/** 檢視模式記在 localStorage，桌機與手機各記一份（設計稿指定）。 */
function useIssueView(key: string): [ViewMode, (v: ViewMode) => void] {
  const [v, setV] = useState<ViewMode>(() => {
    try {
      const s = localStorage.getItem(key);
      return s === 'card' || s === 'grid' || s === 'list' ? s : 'card';
    } catch {
      return 'card';
    }
  });
  const set = (x: ViewMode) => {
    setV(x);
    try {
      localStorage.setItem(key, x);
    } catch {
      /* 無痕模式等情境忽略 */
    }
  };
  return [v, set];
}

const HoverCss = () => (
  <style>
    {'.hh-issue-row:hover{background:#f8fafc}.hh-issue-tile{transition:box-shadow .15s,transform .15s}.hh-issue-tile:hover{box-shadow:0 4px 12px rgba(0,0,0,0.08);transform:translateY(-1px)}'}
  </style>
);

function ViewIcon({ mode }: { mode: ViewMode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      {mode === 'card' && (
        <>
          <rect x="3" y="4" width="18" height="7" rx="1.5" />
          <rect x="3" y="13" width="18" height="7" rx="1.5" />
        </>
      )}
      {mode === 'grid' && (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </>
      )}
      {mode === 'list' && <path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" />}
    </svg>
  );
}

function ViewToggle({
  value,
  onChange,
  compact,
}: {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
  compact?: boolean;
}) {
  return (
    <div
      className="flex"
      style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 8, padding: 2, gap: 2 }}
    >
      {VIEWS.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            title={o.label}
            onClick={() => onChange(o.id)}
            className="flex items-center justify-center gap-[5px] border-0 text-xs font-semibold cursor-pointer font-sans transition-all duration-150"
            style={{
              padding: compact ? '6px 9px' : '5px 10px',
              minWidth: compact ? 32 : 0,
              borderRadius: 6,
              background: on ? T.surface : 'transparent',
              boxShadow: on ? T.shadow : 'none',
              color: on ? T.text : T.textMuted,
            }}
          >
            <ViewIcon mode={o.id} />
            {!compact && o.label}
          </button>
        );
      })}
    </div>
  );
}

// ── 卡片 ─────────────────────────────────────────────────────────────

function issueLink(issue: Issue, open: () => void) {
  return {
    href: hrefFor('issues', issue.id),
    onClick(e: React.MouseEvent<HTMLAnchorElement>) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      open();
    },
  };
}

function IssueCard({
  issue,
  onClick,
  mobile,
}: {
  issue: Issue;
  onClick: () => void;
  mobile?: boolean;
}) {
  const sev = sevStyle[issue.severity];
  const stat = statStyle[issue.status];

  if (mobile) {
    return (
      <a
        className="hh-issue-tile cursor-pointer text-inherit no-underline break-words block"
        {...issueLink(issue, onClick)}
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: T.radiusSm,
          padding: '12px 14px',
          boxShadow: T.shadow,
          borderLeft: `3px solid ${sev.color}`,
          marginBottom: 10,
        }}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span style={{ fontFamily: MONO, fontSize: 12, color: T.textMuted }}>
            {shortId(issue.id)}
          </span>
          <div className="flex gap-[5px]">
            <Badge color={sev.color} bg={sev.bg} border={sev.border}>
              {sev.label}
            </Badge>
            <Badge color={stat.color} bg={stat.bg} border={stat.border}>
              {stat.label}
            </Badge>
          </div>
        </div>
        <div className="text-sm font-semibold text-text mb-1">{issue.title}</div>
        <div className="text-xs" style={{ color: T.textMuted }}>
          負責人　{issue.assignee || '未指派'} · {formatDate(issue.updated_at)}
        </div>
      </a>
    );
  }

  return (
    <a
      className="hh-issue-tile cursor-pointer text-inherit no-underline break-words block"
      {...issueLink(issue, onClick)}
      style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: T.radius,
        padding: '18px 20px',
        boxShadow: T.shadow,
        borderLeft: `3px solid ${sev.color}`,
        marginBottom: 10,
      }}
    >
      <div className="flex items-center gap-2.5 mb-2.5 flex-wrap">
        <span style={{ fontFamily: MONO, fontSize: 12, color: T.textMuted }}>
          {shortId(issue.id)}
        </span>
        <span className="flex-1 text-[15px] font-semibold text-text" style={{ minWidth: 120 }}>
          {issue.title}
        </span>
        <Badge color={sev.color} bg={sev.bg} border={sev.border}>
          {sev.label}
        </Badge>
        <Badge color={stat.color} bg={stat.bg} border={stat.border}>
          {stat.label}
        </Badge>
      </div>
      <div className="text-[13px] flex gap-4 flex-wrap" style={{ color: T.textMuted }}>
        <span>負責人　{issue.assignee || '未指派'}</span>
        {issue.related_config_key && (
          <span style={{ fontFamily: MONO }}>參數：{issue.related_config_key}</span>
        )}
        <span>建立：{formatDate(issue.created_at)}</span>
        <span>更新：{formatDate(issue.updated_at)}</span>
      </div>
    </a>
  );
}

// ── 方格 ─────────────────────────────────────────────────────────────

function IssueSquare({
  issue,
  onClick,
  mobile,
}: {
  issue: Issue;
  onClick: () => void;
  mobile?: boolean;
}) {
  const sev = sevStyle[issue.severity];
  const stat = statStyle[issue.status];
  return (
    <a
      className="hh-issue-tile cursor-pointer text-inherit no-underline break-words flex flex-col"
      {...issueLink(issue, onClick)}
      style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderTop: `3px solid ${sev.color}`,
        borderRadius: mobile ? T.radiusSm : T.radius,
        padding: mobile ? 12 : '16px 18px',
        boxShadow: T.shadow,
        aspectRatio: '1 / 1',
        minWidth: 0,
      }}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span style={{ fontFamily: MONO, fontSize: mobile ? 10 : 11, color: T.textMuted }}>
          {shortId(issue.id)}
        </span>
        <Badge color={sev.color} bg={sev.bg} border={sev.border}>
          {sev.label}
        </Badge>
      </div>
      <div
        className="font-bold text-text"
        style={{
          fontSize: mobile ? 13 : 15,
          lineHeight: 1.4,
          marginTop: mobile ? 8 : 12,
          ...clamp(mobile ? 3 : 2),
        }}
      >
        {issue.title}
      </div>
      <span className="text-xs text-text-muted truncate my-1">負責人　{issue.assignee || '未指派'}</span>
      {!mobile && (
        <div
          style={{ fontSize: 12, color: T.textSec, lineHeight: 1.6, marginTop: 6, ...clamp(3) }}
        >
          {issue.description}
        </div>
      )}
      <div
        className="flex justify-between"
        style={{
          marginTop: 'auto',
          paddingTop: mobile ? 8 : 10,
          borderTop: `1px solid ${T.borderLight}`,
          flexDirection: mobile ? 'column' : 'row',
          alignItems: mobile ? 'flex-start' : 'center',
          gap: mobile ? 5 : 6,
        }}
      >
        <Badge color={stat.color} bg={stat.bg} border={stat.border}>
          {stat.label}
        </Badge>
        <span
          className="text-xs whitespace-nowrap overflow-hidden text-ellipsis max-w-full"
          style={{ color: T.textMuted }}
        >
          {formatDate(issue.updated_at).slice(5)}
        </span>
      </div>
    </a>
  );
}

// ── 列表 ─────────────────────────────────────────────────────────────

function IssueTable({
  items,
  onSelect,
  mobile,
}: {
  items: Issue[];
  onSelect: (i: Issue) => void;
  mobile?: boolean;
}) {
  if (mobile) {
    return (
      <div
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: T.radiusSm,
          overflow: 'hidden',
          boxShadow: T.shadow,
        }}
      >
        {items.map((issue, i) => {
          const sev = sevStyle[issue.severity];
          const stat = statStyle[issue.status];
          return (
            <a
              key={issue.id}
              className="hh-issue-row text-inherit no-underline flex items-center gap-2.5 cursor-pointer"
              {...issueLink(issue, () => onSelect(issue))}
              style={{
                padding: '11px 12px',
                borderBottom: i < items.length - 1 ? `1px solid ${T.borderLight}` : 'none',
                minHeight: 52,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: sev.color,
                  flexShrink: 0,
                }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-text whitespace-nowrap overflow-hidden text-ellipsis">
                  {issue.title}
                </div>
                <div className="text-xs mt-0.5" style={{ color: T.textMuted }}>
                  <span style={{ fontFamily: MONO }}>{shortId(issue.id)}</span> ·{' '}
                  {formatDate(issue.updated_at)}
                  <span className="block truncate">負責人　{issue.assignee || '未指派'}</span>
                </div>
              </div>
              <Badge color={stat.color} bg={stat.bg} border={stat.border}>
                {stat.label}
              </Badge>
            </a>
          );
        })}
      </div>
    );
  }

  const COLS = '84px minmax(0,1fr) 64px 76px 110px';
  return (
    <div
      style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: T.radius,
        overflow: 'hidden',
        boxShadow: T.shadow,
      }}
    >
      <div
        className="grid text-xs font-bold uppercase"
        style={{
          gridTemplateColumns: COLS,
          gap: 12,
          padding: '9px 16px',
          background: T.bg,
          borderBottom: `1px solid ${T.border}`,
          color: T.textMuted,
          letterSpacing: '0.5px',
        }}
      >
        <span>編號</span>
        <span>標題</span>
        <span>嚴重度</span>
        <span>狀態</span>
        <span>更新日期</span>
      </div>
      {items.map((issue, i) => {
        const sev = sevStyle[issue.severity];
        const stat = statStyle[issue.status];
        return (
          <a
            key={issue.id}
            className="hh-issue-row text-inherit no-underline grid items-center cursor-pointer"
            {...issueLink(issue, () => onSelect(issue))}
            style={{
              gridTemplateColumns: COLS,
              gap: 12,
              padding: '11px 16px',
              borderBottom: i < items.length - 1 ? `1px solid ${T.borderLight}` : 'none',
            }}
          >
            <span style={{ fontFamily: MONO, fontSize: 12, color: T.textMuted }}>
              {shortId(issue.id)}
            </span>
            <span className="flex items-center gap-2 min-w-0">
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: sev.color,
                  flexShrink: 0,
                }}
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-text truncate">{issue.title}</span>
                <span className="block text-xs text-text-muted truncate">負責人　{issue.assignee || '未指派'}</span>
              </span>
            </span>
            <span className="text-xs font-semibold" style={{ color: sev.color }}>
              {sev.label}
            </span>
            <Badge color={stat.color} bg={stat.bg} border={stat.border} size="sm">
              {stat.label}
            </Badge>
            <span className="text-xs" style={{ color: T.textMuted, fontFamily: MONO }}>
              {formatDate(issue.updated_at)}
            </span>
          </a>
        );
      })}
    </div>
  );
}

// ── 附件 ─────────────────────────────────────────────────────────────

function AttachmentLink({ issueId, file }: { issueId: string; file: IssueAttachment }) {
  const name = file.display_name || file.name;
  const [preview, setPreview] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!file.is_image) return;
    const controller = new AbortController();
    let url = '';
    setError(false);
    fetchIssueAttachment(issueId, file.name, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        // 僅允許點開點陣圖，其他內容只能下載。
        if (!/^image\/(png|jpeg|gif|webp|bmp)$/i.test(blob.type)) {
          setError(true);
          return;
        }
        url = URL.createObjectURL(blob);
        setPreview(url);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [issueId, file.name, file.is_image, attempt]);

  const download = async () => {
    setBusy(true);
    try {
      const blob = await fetchIssueAttachment(issueId, file.name);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      window.setTimeout(URL.revokeObjectURL.bind(URL, link.href), 1000);
      if (!file.is_image) setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1 min-w-0 text-xs">
      {file.is_image && !error && (preview ? (
        <a href={preview} target="_blank" rel="noreferrer" title="放大圖片">
          <img src={preview} alt={name} onError={() => setError(true)}
            className="w-24 h-24 rounded-lg object-cover border border-border" />
        </a>
      ) : <span>載入圖片中…</span>)}
      {error && (file.is_image ? (
        <button className="text-red" onClick={() => { setPreview(''); setAttempt(attempt + 1); }}>
          預覽失敗，重試
        </button>
      ) : <span role="alert" className="text-red">下載失敗，請再試一次</span>)}
      {preview && !error ? (
        <a className="text-accent-strong break-all" href={preview} download={name}>{name}</a>
      ) : (
        <button disabled={busy} onClick={download}
          className="text-accent-strong text-left break-all disabled:opacity-50">
          {busy ? '下載中…' : name}
        </button>
      )}
      <span className="text-text-sec">{file.size_display}</span>
    </div>
  );
}

function IssueAttachments({ issueId, canDelete }: { issueId: string; canDelete?: boolean }) {
  const { data, loading, error, reload } = useApi(
    (signal) => fetchIssueAttachments(issueId, signal), [issueId]
  );
  if (loading) return <div className="text-xs mt-3 text-text-sec">正在讀取附件…</div>;
  if (error) return <ErrorState message="附件清單載入失敗" onRetry={reload} />;
  if (!data?.length) return null;

  const remove = async (file: IssueAttachment) => {
    if (!window.confirm(`確定移除附件「${file.display_name || file.name}」？`)) return;
    try {
      await deleteIssueAttachment(issueId, file.name);
      reload();
    } catch (e) {
      alert(`移除失敗：${(e as Error).message}`);
    }
  };

  return (
    <div className="mt-4">
      <div className="text-xs font-bold mb-2 text-text-sec">附件 · {data.length}</div>
      <div className="flex flex-wrap gap-2">
        {data.map((file) => (
          <div key={file.name} className="flex items-start gap-2 max-w-full p-2 border border-border rounded-lg">
            <AttachmentLink issueId={issueId} file={file} />
            {canDelete && (
              <button onClick={() => remove(file)} title="移除附件"
                aria-label={`移除附件 ${file.display_name || file.name}`}
                className="text-text-sec text-lg w-7 h-7 hover:bg-red-bg rounded-md shrink-0">×</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 詳細 ─────────────────────────────────────────────────────────────

function IssueDetail({
  issue,
  onBack,
  dense,
  canManage,
  onUpdated,
}: {
  issue: Issue;
  onBack: () => void;
  dense?: boolean;
  canManage?: boolean;
  onUpdated: (i: Issue) => void;
}) {
  const sev = sevStyle[issue.severity];
  const stat = statStyle[issue.status];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [comment, setComment] = useState('');

  const submitComment = async () => {
    const t = comment.trim();
    if (!t) return;
    setBusy(true);
    setErr(null);
    try {
      onUpdated(await addIssueComment(issue.id, t));
      setComment('');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const comments = issue.comments ?? [];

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
          borderRadius: T.radius,
          padding: dense ? 16 : 24,
          boxShadow: T.shadow,
        }}
      >
        <div className="flex flex-wrap gap-2.5 mb-3">
          <span style={{ fontFamily: MONO, fontSize: 12, color: T.textMuted }}>{issue.id}</span>
          <Badge color={sev.color} bg={sev.bg} border={sev.border}>
            {sev.label}
          </Badge>
          <Badge color={stat.color} bg={stat.bg} border={stat.border}>
            {stat.label}
          </Badge>
        </div>
        <div className={`${dense ? 'text-base' : 'text-[20px]'} font-bold text-text mb-2`}>
          {issue.title}
        </div>
        <div className="text-xs mb-4 flex gap-4 flex-wrap" style={{ color: T.textMuted }}>
          <span>建立：{formatDate(issue.created_at)}</span>
          <span>更新：{formatDate(issue.updated_at)}</span>
          {issue.related_config_key && (
            <ConfigReferences names={[issue.related_config_key]} />
          )}
        </div>
        <div
          className={`${dense ? 'text-[13px]' : 'text-sm'} text-text leading-[1.7] bg-bg rounded-[8px] whitespace-pre-wrap`}
          style={{ border: `1px solid ${T.border}`, padding: dense ? 12 : 16 }}
        >
          {issue.description || '（沒有詳細描述）'}
        </div>

        <IssueAttachments issueId={issue.id} canDelete={canManage} />

        {err && (
          <div
            className="text-xs mt-3"
            style={{
              color: T.red,
              background: T.redBg,
              border: `1px solid ${T.redBorder}`,
              borderRadius: 6,
              padding: '6px 10px',
            }}
          >
            {err}
          </div>
        )}

        <IssueWorkflow issue={issue} onUpdated={onUpdated} canManage={canManage} />

        {/* 留言（任何登入者） */}
        <div className="mt-5">
          <div className="text-xs font-bold mb-2" style={{ color: T.textMuted }}>
            留言{comments.length > 0 && ` · ${comments.length}`}
          </div>
          {comments.map((c) => (
            <div
              key={c.id}
              className="mb-2"
              style={{
                background: T.bg,
                border: `1px solid ${T.border}`,
                borderRadius: 8,
                padding: '8px 12px',
              }}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[12px] font-semibold text-text">{c.author}</span>
                <span className="text-xs" style={{ color: T.textMuted }}>
                  {formatDate(c.created_at)}
                </span>
              </div>
              <div className="text-[13px] text-text whitespace-pre-wrap leading-[1.6]">
                {c.text}
              </div>
            </div>
          ))}
          <div className="flex gap-2 items-end mt-2">
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder="新增留言…"
              className="flex-1 min-w-0 text-[13px] text-text outline-none resize-none bg-white font-sans"
              style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: '8px 10px' }}
            />
            <button
              onClick={submitComment}
              disabled={busy || !comment.trim()}
              className="px-4 py-2 text-[13px] font-bold text-white bg-primary border-0 rounded-[8px] cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              送出
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 內容區（三種檢視共用） ───────────────────────────────────────────

function IssueCollection({
  view,
  items,
  onSelect,
  mobile,
}: {
  view: ViewMode;
  items: Issue[];
  onSelect: (i: Issue) => void;
  mobile?: boolean;
}) {
  if (view === 'list') return <IssueTable items={items} onSelect={onSelect} mobile={mobile} />;
  if (view === 'grid') {
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: mobile
            ? 'repeat(2, minmax(0,1fr))'
            : 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: mobile ? 10 : 14,
        }}
      >
        {items.map((i) => (
          <IssueSquare key={i.id} issue={i} onClick={() => onSelect(i)} mobile={mobile} />
        ))}
      </div>
    );
  }
  return (
    <>
      {items.map((i) => (
        <IssueCard key={i.id} issue={i} onClick={() => onSelect(i)} mobile={mobile} />
      ))}
    </>
  );
}

// ── Page ─────────────────────────────────────────────────────────────

export default function Issues({ onNav, onCreate, onLogout, isAdmin, isManager, onAdminClick }: Props) {
  const isMobile = useIsMobile();
  const [filter, setFilter] = useViewState<Filter>('filter', 'all');
  const [severity, setSeverity] = useViewState<Severity | 'all'>('severity','all');
  const [scope, setScope] = useViewState<'all' | 'mine' | 'assigned'>('scope','all');
  const [query, setQuery] = useViewState('query', '');
  const [searchOpen, setSearchOpen] = useState(false);
  const [view, setView] = useIssueView(
    isMobile ? 'hh-issue-view-mobile' : 'hh-issue-view-desktop'
  );
  const { data, loading, error, reload } = useApi<Issue[]>((signal) => fetchIssues({}, signal), []);
  const issues = data ?? [];
  const { selected, setSelected, back, missing } = useRecordDetail('issues', issues);
  const missingDetail = <MissingDetail name="回報" back={back} />;

  const stats = useMemo(
    () => [
      { label: '全部', val: issues.length, color: T.text },
      { label: '待處理', val: issues.filter((i) => i.status === 'open').length, color: T.amber },
      {
        label: '處理中',
        val: issues.filter((i) => i.status === 'in-progress').length,
        color: T.purple,
      },
      { label: '已解決', val: issues.filter((i) => i.status === 'resolved').length, color: T.green },
    ],
    [issues]
  );

  const username = auth.getUsername();
  const base = useMemo(() => issues.filter(i =>
    (filter === 'all' || i.status === filter) &&
    (severity === 'all' || i.severity === severity) &&
    (scope === 'all' || (scope === 'mine' ? i.reporter === username : i.assignee === username && i.status !== 'resolved'))
  ), [issues, filter, severity, scope, username]);
  const match = (i: Issue, text: string) => [i.title, i.id, i.description, i.related_config_key,
    i.assignee, i.reporter, i.software, i.fixed_version, i.affected_version, i.cause, i.resolution, i.scenario,
  ].some(value => value?.toLowerCase().includes(text.trim().toLowerCase()));
  const filtered = base.filter(i => match(i, query));
  const scopeButtons = (
    <div className={isMobile ? 'flex flex-wrap items-center gap-2 mb-3' : 'flex flex-col gap-1'}>
      {(['all','mine','assigned'] as const).map((value, idx) =>
        <button key={value} aria-pressed={scope === value}
          className="text-[13px] md:text-sm text-left font-medium text-text-sec px-2.5 py-2 rounded-lg hover:bg-bg aria-pressed:text-accent-strong aria-pressed:bg-blue-50 aria-pressed:font-semibold"
          onClick={() => { setSelected(null); setScope(value); }}>
          {['所有人','我回報的','待我處理'][idx]}
        </button>)}
      {isMobile && <select aria-label="嚴重程度" className="rounded-lg border border-border p-2 text-xs bg-white"
        value={severity} onChange={e => setSeverity(e.target.value as typeof severity)}>
        <option value="all">全部程度</option>
        {Object.entries(sevStyle).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>}
    </div>
  );

  /** 狀態更新/留言後，同步詳細頁與列表，避免要重新整理才看得到。 */
  const handleUpdated = () => {
    reload();
  };

  const handleSearch = (q: string) => {
    setQuery(q);
    if (selected) setSelected(null);
  };

  const renderResult = {
    match,
    render: (item: Issue, i: number, onClose: () => void) => (
      <IssueCard
        key={`s-${i}`}
        issue={item}
        onClick={() => {
          setSelected(item);
          onClose();
        }}
        mobile
      />
    ),
  };

  const emptyState = (
    <EmptyState
      title={query ? `找不到「${query}」的相關回報` : '目前沒有異常回報'}
      hint={
        query
          ? '請嘗試不同的關鍵字。'
          : filter === 'all' && scope === 'all' && severity === 'all'
            ? '可由「+ 新增回報」開始建立。'
            : '此篩選條件下沒有資料。'
      }
    />
  );

  // ── 手機 ──
  if (isMobile) {
    return (
      <div className="w-full h-full flex flex-col bg-bg font-sans relative">
        <HoverCss />
        <TopBar />
        <NavHeader
          active="issues"
          onNav={onNav}
          onLogout={onLogout}
          isAdmin={isAdmin}
          onAdminClick={onAdminClick}
          mobile
        />
        <MobileSearchOverlay
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          placeholder="搜尋異常標題、ID、相關參數..."
          data={base}
          renderResult={renderResult}
        />
        {missing && !loading && !error ? missingDetail : selected ? (
          <main className="flex-1 overflow-y-auto px-3.5 pb-20 pt-3.5">
            <IssueDetail key={selected.id}
              issue={selected}
              onBack={back}
              dense
              canManage={isManager}
              onUpdated={handleUpdated}
            />
          </main>
        ) : (
          <>
            <div
              className="bg-white px-3.5 py-2.5 flex gap-1.5 overflow-x-auto flex-shrink-0 no-scrollbar"
              style={{ borderBottom: `1px solid ${T.border}` }}
            >
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'open', label: '待處理' },
                  { id: 'in-progress', label: '處理中' },
                  { id: 'resolved', label: '已解決' },
                ] as { id: Filter; label: string }[]
              ).map((f) => {
                const on = filter === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => setFilter(f.id)}
                    className="rounded-[20px] text-[13px] font-semibold cursor-pointer whitespace-nowrap transition-all duration-150"
                    style={{
                      padding: '5px 14px',
                      background: on ? T.primary : 'white',
                      color: on ? 'white' : T.textMuted,
                      border: `1px solid ${on ? T.primary : T.border}`,
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
            <main className="flex-1 overflow-y-auto px-3.5 pt-3 pb-20">
              {scopeButtons}
              <div className="flex justify-between items-center mb-3 gap-2">
                <span className="text-lg font-bold text-text">異常回報</span>
                <div className="flex items-center gap-2">
                  <ViewToggle value={view} onChange={setView} compact />
                  <button
                    onClick={onCreate}
                    className="flex items-center gap-1 px-3 py-2 bg-accent text-white border-0 rounded-[8px] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    + 新增
                  </button>
                </div>
              </div>
              {loading && <LoadingState />}
              {error && <ErrorState message={error} onRetry={reload} />}
              {!loading && !error && filtered.length === 0 && emptyState}
              {!loading && !error && filtered.length > 0 && (
                <IssueCollection view={view} items={filtered} onSelect={setSelected} mobile />
              )}
            </main>
          </>
        )}
        {!selected && <SearchFAB onOpen={() => setSearchOpen(true)} />}
        <MobileNav active="issues" onNav={onNav} />
      </div>
    );
  }

  // ── 桌機 ──
  return (
    <div className="w-full h-full flex flex-col bg-bg font-sans">
      <HoverCss />
      <TopBar />
      <NavHeader
        active="issues"
        onNav={onNav}
        search={{ value: query, onChange: handleSearch, placeholder: '搜尋異常回報' }}
        onLogout={onLogout}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />
      <div
        className="bg-white px-6 py-4 flex items-center gap-3 lg:gap-6 flex-shrink-0"
        style={{ borderBottom: `1px solid ${T.border}` }}
      >
        <h1 className="text-xl lg:text-2xl font-bold pr-4 lg:pr-7 border-r border-border">異常回報</h1>
        {stats.map(s => (
          <div key={s.label} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: s.color }} />
            <span className="text-sm text-text-sec font-medium">{s.label}</span>
            <span className="text-lg font-bold tabular-nums">{s.val}</span>
          </div>
        ))}
        <button onClick={onCreate}
          className="ml-auto flex items-center gap-1.5 px-4 py-2.5 bg-accent hover:bg-accent-strong text-white rounded-lg shadow-soft text-sm font-semibold">
          + 新增回報
        </button>
      </div>
      <div className="flex flex-1 overflow-hidden">
        <aside className="w-[186px] lg:w-[220px] bg-white border-r border-border px-3 py-6 flex-shrink-0 overflow-y-auto">
          <SidebarLabel>篩選</SidebarLabel>
          {(
            [
              { id: 'all', label: '全部回報' },
              { id: 'open', label: '待處理' },
              { id: 'in-progress', label: '處理中' },
              { id: 'resolved', label: '已解決' },
            ] as { id: Filter; label: string }[]
          ).map((f) => (
            <SidebarItem key={f.id} active={filter === f.id} onClick={() => { setSelected(null); setFilter(f.id); }}>
              {f.label}
            </SidebarItem>
          ))}
          <div className="h-px my-3" style={{ background: T.border }} />
          <SidebarLabel>負責範圍</SidebarLabel>
          {scopeButtons}
          <div className="h-px my-3" style={{ background: T.border }} />
          <SidebarLabel>嚴重程度</SidebarLabel>
          <SidebarItem active={severity === 'all'} onClick={() => {setSelected(null); setSeverity('all');}}>全部程度</SidebarItem>
          {Object.entries(sevStyle).map(([k, v]) => {
            const isActive = severity === k;
            return (
              <button
                key={k}
                onClick={() => { setSelected(null); setSeverity(k as Severity); }}
                className="flex items-center gap-2 w-full text-left rounded-[8px] mb-0.5 transition-all duration-150 cursor-pointer"
                style={{
                  padding: '8px 10px',
                  border: isActive ? `1px solid ${v.border}` : '1px solid transparent',
                  background: isActive ? v.bg : 'transparent',
                  color: isActive ? v.color : T.textSec,
                  fontSize: 13,
                  fontWeight: isActive ? 600 : 400,
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: v.color }}
                />
                {v.label}
              </button>
            );
          })}
        </aside>
        <main className="flex-1 overflow-y-auto px-6 py-5">
          {loading && <LoadingState />}
          {error && <ErrorState message={error} onRetry={reload} />}
          {!loading &&
            !error &&
            (missing ? missingDetail : selected ? (
              <IssueDetail key={selected.id}
                issue={selected}
                onBack={back}
                canManage={isManager}
                onUpdated={handleUpdated}
              />
            ) : (
              <>
                <div className="flex items-center justify-between mb-3.5 gap-3">
                  <h2 className="text-[17px] font-bold text-text">
                    {scope === 'mine' ? '我回報的案件' : scope === 'assigned' ? '待我處理的案件' : '案件列表'}
                  </h2>
                  <div className="flex items-center gap-3">
                    <ViewToggle value={view} onChange={setView} />
                    <span className="text-xs whitespace-nowrap" style={{ color: T.textMuted }}>
                      {filtered.length} 筆
                    </span>
                  </div>
                </div>
                {filtered.length === 0 ? (
                  emptyState
                ) : (
                  <IssueCollection view={view} items={filtered} onSelect={setSelected} />
                )}
              </>
            ))}
        </main>
      </div>
    </div>
  );
}
