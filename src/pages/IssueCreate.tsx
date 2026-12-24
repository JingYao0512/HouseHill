import type { ReportSource } from '../hooks/useReport';
import { hrefFor } from '../hooks/useHashRoute';
import { softwareStyle } from '../tokens';
import type { IssueContext } from '../api';
import { flatten } from '../parameters';
import { useDetail } from '../hooks/useHashRoute';
import { useEffect, useMemo, useState, useRef } from 'react';
import { TopBar } from '../components/TopBar';
import { NavHeader } from '../components/NavHeader';
import { MobileNav } from '../components/MobileNav';
import {
  ChevronRight,
  PencilIcon,
  FileTextIcon,
  TriangleIcon,
  PaperclipIcon,
  SearchIcon,
} from '../components/icons';
import { T, sevStyle, type Severity } from '../tokens';
import {
  ApiError,
  createIssue,
  uploadIssueAttachment,
  fetchConfig,
  type WorkbookData,
} from '../api';
import { useApi } from '../hooks/useApi';
import type { PageId } from '../types';
import { useIsMobile } from '../hooks/useMediaQuery';

interface Props {
  source?: ReportSource;
  onConsumed?: () => void;
  onNav: (id: PageId) => void;
  onDone: (issueId?: string) => void;
  onCancel: () => void;
  visible?: boolean;
  onDraft?: (keep: boolean) => void;
  onLogout?: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
}

function SeverityOption({
  value,
  selected,
  onClick,
}: {
  value: Severity;
  selected: Severity;
  onClick: (v: Severity) => void;
}) {
  const s = sevStyle[value];
  const isSelected = selected === value;
  return (
    <button
      onClick={() => onClick(value)}
      className="flex-1 cursor-pointer transition-all duration-150 text-center relative"
      style={{
        padding: '12px 10px',
        border: `1.5px solid ${isSelected ? s.color : T.border}`,
        borderRadius: 10,
        background: isSelected ? s.bg : T.surface,
      }}
    >
      {isSelected && (
        <div
          className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center"
          style={{ background: s.color }}
        >
          <span className="text-white text-[9px] font-black">✓</span>
        </div>
      )}
      <div
        className="inline-block text-[11px] font-bold px-2.5 py-[3px] rounded-[20px] mb-1.5"
        style={{ color: s.color, background: s.bg, border: `1px solid ${s.border}` }}
      >
        {s.label}
      </div>
      <div className="text-[11px] text-text-muted leading-snug">{s.desc}</div>
    </button>
  );
}

const steps = '重現步驟\n1. \n2. \n\n預期結果\n\n實際結果\n';

function InsertSteps({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const next = value ? value + '\n\n' + steps : steps;
  return <button className="text-accent text-xs font-semibold p-2 disabled:opacity-50"
    disabled={next.length > 5000 || value.includes(steps.trim())}
    onClick={() => onChange(next)}>插入重現步驟</button>;
}

function ReportFields({ f }: { f: ReturnType<typeof useIssueForm> }) {
  const cls = 'block mt-1.5 border border-border rounded-lg w-full bg-white text-sm p-2.5 font-normal text-text';
  return <div className="grid grid-cols-2 gap-3 mt-4 text-xs text-text-sec font-semibold">
    <label>發生軟體
      <select className={cls} aria-label="發生軟體" value={f.context.software ?? ''}
        onChange={e => f.updateContext({software:e.target.value as IssueContext['software']})}>
        <option value="">未指定</option>
        {Object.entries(softwareStyle).map(([key, sw]) => <option key={key} value={key}>{sw.label}</option>)}
      </select>
    </label>
    <label>發生版本
      <input className={cls} placeholder="未知可留白" maxLength={80} value={f.context.affected_version ?? ''}
        onChange={e => f.updateContext({affected_version:e.target.value})} />
    </label>
    <label className="col-span-2">發生情境
      <input className={cls} maxLength={500} placeholder="例如匯出影像到 PACS 時" value={f.context.scenario ?? ''}
        onChange={e => f.updateContext({scenario:e.target.value})} />
    </label>
    {f.context.article_slug && <div className="col-span-2 flex items-center gap-3 rounded-lg bg-blue-50 p-3">
      <span className="break-all">參考文章 · {f.context.article_slug}</span>
      <button className="text-accent ml-auto shrink-0" onClick={() => f.updateContext({article_slug:''})}>移除文章</button>
    </div>}
  </div>;
}

function PlainEditor({
  value,
  onChange,
  minHeight = 160,
}: {
  value: string;
  onChange: (v: string) => void;
  minHeight?: number;
}) {
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  return (
    <div
      className="overflow-hidden bg-white"
      style={{ border: `1.5px solid ${T.border}`, borderRadius: 10 }}
    >
      <div className="flex bg-bg" style={{ borderBottom: `1px solid ${T.border}` }}>
        {(['write', 'preview'] as const).map((id) => {
          const isActive = tab === id;
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className="px-4 py-2 border-0 bg-transparent text-xs font-semibold cursor-pointer transition-all duration-150"
              style={{
                color: isActive ? T.accent : T.textMuted,
                borderBottom: isActive ? `2px solid ${T.accent}` : '2px solid transparent',
              }}
            >
              {id === 'write' ? '編輯' : '預覽'}
            </button>
          );
        })}
        <div className="ml-auto"><InsertSteps value={value} onChange={onChange} /></div>
      </div>
      {tab === 'write' ? (
        <textarea
          maxLength={5000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="block w-full px-4 py-3.5 border-0 outline-none resize-y font-mono text-[13px] text-text bg-white leading-[1.7]"
          style={{ minHeight }}
          placeholder="請描述異常情況..."
        />
      ) : (
        <div className="px-4 py-3.5 text-[13px] text-text leading-[1.8]" style={{ minHeight }}>
          {value ? (
            <pre className="font-sans whitespace-pre-wrap m-0 leading-[1.8]">{value}</pre>
          ) : (
            <span className="text-text-muted italic">（尚無內容）</span>
          )}
        </div>
      )}
    </div>
  );
}

function ParamSelector({
  selected,
  onChange,
  config,
}: {
  selected: string;
  onChange: (v: string) => void;
  config: WorkbookData | null;
}) {
  const [search, setSearch] = useState('');
  const allKeys = useMemo(() => flatten(config ?? null).map(p => p.uid).sort(), [config]);
  const filtered = allKeys.filter(k => k.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <div className="overflow-hidden" style={{ border: `1.5px solid ${T.border}`, borderRadius: 10 }}>
      <div
        className="px-3 py-2 bg-bg flex items-center gap-2"
        style={{ borderBottom: `1px solid ${T.border}` }}
      >
        <SearchIcon width={13} height={13} className="text-text-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-transparent border-0 outline-none text-xs font-mono text-text flex-1"
          placeholder="搜尋參數..."
        />
      </div>
      <div className="max-h-[120px] overflow-y-auto px-2.5 py-2 flex flex-wrap gap-1.5">
        {allKeys.length === 0 ? (
          <div className="text-[11px] text-text-muted px-1 py-2">
            （尚未載入設定資料，您仍可手動輸入參數名稱）
          </div>
        ) : (
          filtered.map((k) => {
            const isOn = selected === k;
            return (
              <button
                key={k}
                onClick={() => onChange(isOn ? '' : k)}
                className="font-mono break-all text-left text-[11px] font-medium cursor-pointer transition-all duration-150"
                style={{
                  color: isOn ? T.accentStrong : T.textSec,
                  background: isOn ? T.accentBg : T.bg,
                  border: `1px solid ${isOn ? T.accentBorder : T.border}`,
                  padding: '3px 9px',
                  borderRadius: 5,
                }}
              >
                {isOn ? '✓ ' : ''}
                {k}
              </button>
            );
          })
        )}
      </div>
      <div
        className="px-3 py-2 bg-bg"
        style={{ borderTop: `1px solid ${T.border}` }}
      >
        <input
          value={selected}
          onChange={(e) => onChange(e.target.value)}
          className="bg-white w-full px-2 py-1 rounded text-xs font-mono outline-none"
          style={{ border: `1px solid ${T.border}` }}
          placeholder="或手動輸入參數名稱"
        />
      </div>
    </div>
  );
}

function CardHeader({
  icon,
  title,
  required,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <div
      className="bg-bg px-5 py-3 text-[13px] font-bold text-text-sec flex items-center gap-2"
      style={{ borderBottom: `1px solid ${T.border}` }}
    >
      {icon}
      {title}
      {required && <span className="text-[11px] font-bold text-red">*</span>}
      {hint && <span className="ml-auto text-[11px] text-text-muted font-normal">{hint}</span>}
    </div>
  );
}

type FailedUpload = { file: File; reason: string };

function useIssueForm(onDone: (id?: string) => void, resetStep: () => void) {
  const [context, setContext] = useState<IssueContext>({});
  const updateContext = (values: IssueContext) => setContext(prev => ({...prev, ...values}));
  const [failed, setFailed] = useState<FailedUpload[]>([]);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [description, setDescription] = useState('');
  const hasDescription = !!description.trim() && description.trim() !== steps.trim();
  const { id: initialParam } = useDetail('issue-create');
  const [relatedConfigKey, setRelatedConfigKey] = useState(initialParam ?? '');
  // 從另一個參數開啟草稿時更新位置，保留已填的文字和附件。
  const lastParam = useRef(initialParam);
  useEffect(() => {
    if (initialParam && initialParam !== lastParam.current) {
      lastParam.current = initialParam;
      setRelatedConfigKey(initialParam);
    }
  }, [initialParam]);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadWarning, setUploadWarning] = useState<string | null>(null);

  const addFiles = (incoming: FileList | File[]) => {
    if (submitting) return;
    const list = Array.from(incoming);
    const limit = MAX_ATTACHMENT_MB * 1024 * 1024;
    const skipped = list.filter((file) => file.size > limit);
    setUploadWarning(skipped.length
      ? `以下檔案超過 ${MAX_ATTACHMENT_MB} MB，未加入：${skipped.map((file) => file.name).join('、')}`
      : null);
    setFiles((prev) => [...prev, ...list.filter((file) => file.size <= limit)]);
  };

  const removeFile = (index: number) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const upload = async (id: string, pending: File[]) => {
    const failures: FailedUpload[] = [];
    for (const file of pending) {
      try {
        await uploadIssueAttachment(id, file);
      } catch (e) {
        failures.push({ file, reason: e instanceof ApiError ? e.message : '請檢查網路連線' });
      }
    }
    setFailed(failures);
  };

  const submit = async () => {
    if (submitting || submittedId || !title.trim() || !hasDescription) return;
    setSubmitting(true);
    setError(null);
    try {
      const issue = await createIssue({
        ...context,
        title: title.trim(),
        description: description.trim(),
        severity,
        related_config_key: relatedConfigKey.trim(),
      });
      await upload(issue.id, files);
      setSubmittedId(issue.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const retry = async () => {
    if (!submittedId || submitting || !failed.length) return;
    setSubmitting(true);
    try {
      await upload(submittedId, failed.map(({ file }) => file));
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    resetStep();
    setContext({});
    setFailed([]);
    setTitle('');
    setSeverity('medium');
    setDescription('');
    setRelatedConfigKey('');
    setFiles([]);
    setSubmittedId(null);
    setError(null);
    setUploadWarning(null);
  };

  return {
    context, updateContext,
    title,
    setTitle,
    severity,
    setSeverity,
    description,
    hasDescription,
    setDescription,
    relatedConfigKey,
    setRelatedConfigKey,
    files,
    addFiles,
    removeFile,
    uploadWarning,
    submitting,
    submittedId,
    failed,
    retry,
    error,
    submit,
    reset,
    finish: () => onDone(submittedId ?? undefined),
  };
}

/** 伺服器 MAX_CONTENT_LENGTH 為 10MB；此處與後端一致，不宣稱做不到的上限。 */
const MAX_ATTACHMENT_MB = 10;

/** 附件卡：拖放或點選，送出回報後才真正上傳。 */
function AttachmentCard({
  files,
  onAdd,
  onRemove,
  warning,
}: {
  files: File[];
  onAdd: (f: FileList | File[]) => void;
  onRemove: (index: number) => void;
  warning: string | null;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files?.length) onAdd(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) onAdd(e.target.files);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="w-full text-center cursor-pointer font-sans transition-all duration-150"
        style={{
          border: `1.5px dashed ${dragging ? T.accent : T.border}`,
          borderRadius: 10,
          padding: '28px 20px',
          background: dragging ? T.accentBg : '#fafafa',
        }}
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke={T.textMuted}
          strokeWidth="1.5"
          style={{ margin: '0 auto 10px', display: 'block' }}
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <div className="text-[13px] font-semibold mb-1" style={{ color: T.textSec }}>
          選擇檔案或拖放至此
        </div>
        <div className="text-[11px]" style={{ color: T.textMuted }}>
          支援 PNG、JPG、PDF、LOG 等格式，單檔最大 {MAX_ATTACHMENT_MB}MB
        </div>
      </button>

      <p className="text-xs text-text-sec mt-2">請先遮蔽截圖及日誌中的個人資料。所有登入者均能查看附件。</p>
      {warning && (
        <div
          role="alert"
          className="text-xs mt-2 break-all"
          style={{
            color: T.amber,
            background: T.amberBg,
            border: `1px solid ${T.amberBorder}`,
            borderRadius: 6,
            padding: '6px 10px',
          }}
        >
          {warning}
        </div>
      )}

      {files.length > 0 && (
        <div className="mt-3">
          {files.map((f, index) => (
            <div
              key={index}
              className="flex items-center gap-2 mb-1.5"
              style={{
                background: T.surface,
                border: `1px solid ${T.border}`,
                borderRadius: 8,
                padding: '7px 10px',
              }}
            >
              <span className="text-[13px] text-text flex-1 min-w-0 truncate">{f.name}</span>
              <span className="text-[11px] flex-shrink-0" style={{ color: T.textMuted }}>
                {f.size < 1024 * 1024
                  ? `${Math.round(f.size / 1024)} KB`
                  : `${(f.size / 1024 / 1024).toFixed(1)} MB`}
              </span>
              <button
                type="button"
                onClick={() => onRemove(index)}
                title="移除"
                className="flex-shrink-0 border-0 bg-transparent cursor-pointer text-sm leading-none"
                style={{ color: T.textMuted }}
              >
                ×
              </button>
            </div>
          ))}
          <div className="text-[11px] mt-1" style={{ color: T.textMuted }}>
            共 {files.length} 個檔案，將於送出回報後上傳
          </div>
        </div>
      )}
    </div>
  );
}

type Step = 1 | 2 | 3;
type FormProps = Props & {
  f: ReturnType<typeof useIssueForm>;
  config: WorkbookData | null;
};

function SubmissionResult({ f, onNav, onLogout, isAdmin, onAdminClick, mobile }: Omit<FormProps, 'config'> & {
  mobile: boolean;
}) {
  const partial = f.failed.length > 0;
  return (
    <div className="w-full h-full flex flex-col bg-bg">
      <TopBar />
      <NavHeader active="issues" onNav={onNav} onLogout={onLogout}
        isAdmin={isAdmin} onAdminClick={onAdminClick} mobile={mobile} />
      <main className="flex-1 overflow-y-auto flex p-5">
        <div className="m-auto text-center w-full max-w-md">
          <div aria-hidden className={`w-16 h-16 rounded-full mx-auto mb-4 flex items-center justify-center text-3xl font-bold ${partial ? 'bg-amber-bg text-amber' : 'bg-green-bg text-green'}`}>
            {partial ? '!' : '✓'}
          </div>
          <h1 className="font-extrabold text-xl mb-2">{partial ? '回報已建立，部分附件未上傳' : '回報已送出'}</h1>
          <p className="text-sm text-text-sec mb-3">
            可在「異常回報」搜尋編號 <strong className="font-mono text-accent-strong">{f.submittedId?.slice(0, 8)}</strong> 追蹤進度。
          </p>
          {f.submittedId && <a className="inline-block my-2 text-sm font-semibold text-accent" href={hrefFor('issues', f.submittedId)}>查看此回報 →</a>}
          {f.files.length > 0 && (
            <p role="status" className="text-sm font-semibold">
              附件已上傳 {f.files.length - f.failed.length}/{f.files.length}
            </p>
          )}
          {partial && (
            <div role="alert" className="text-left my-4 rounded-lg border border-amber-border bg-amber-bg p-4 text-sm text-amber-900">
              <p>以下附件上傳失敗，請在離開前重試，無須重新建立回報。</p>
              <ul className="my-2 list-disc pl-5 break-all">
                {f.failed.map(({ file, reason }, i) => <li key={i}>{file.name}（{reason}）</li>)}
              </ul>
              <button onClick={f.retry} disabled={f.submitting}
                className="bg-primary text-white px-4 py-2 rounded-lg disabled:opacity-60">
                {f.submitting ? '重試中…' : '重試失敗的附件'}
              </button>
            </div>
          )}
          <div className="flex gap-2.5 justify-center mt-6">
            <button onClick={f.reset} disabled={f.submitting}
              className="px-4 py-3 bg-white border border-border text-text-sec rounded-lg text-sm font-semibold">
              再新增一筆
            </button>
            <button onClick={f.finish} disabled={f.submitting}
              className="px-4 py-3 bg-primary text-white rounded-lg text-sm font-semibold">
              查看回報列表
            </button>
          </div>
        </div>
      </main>
      {mobile && <MobileNav active="issues" onNav={onNav} />}
    </div>
  );
}

function IssueCreateDesktop({ f, config, onNav, onCancel, onLogout, isAdmin, onAdminClick }: FormProps) {
  const submitEnabled = !!(f.title.trim() && f.hasDescription) && !f.submitting;

  return (
    <div className="w-full h-full flex flex-col bg-bg">
      <TopBar />
      <NavHeader
        active="issues"
        onNav={onNav}
        onLogout={onLogout}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />
      <main className="flex-1 overflow-y-auto py-5">
        <fieldset disabled={f.submitting} className="min-w-0 max-w-[760px] mx-auto px-8 disabled:pointer-events-none">
          <div className="flex items-center gap-2 mb-5 text-[13px] text-text-muted">
            <span className="text-accent cursor-pointer font-medium" onClick={onCancel}>
              異常回報
            </span>
            <ChevronRight width={12} height={12} />
            <span className="font-bold text-text text-base">新增回報</span>
          </div>

          <div
            className="bg-white overflow-hidden mb-4"
            style={{
              border: `1px solid ${T.border}`,
              borderRadius: 12,
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            }}
          >
            <CardHeader icon={<PencilIcon width={14} height={14} />} title="基本資訊" />
            <div className="px-6 py-5">
              <div className="mb-5">
                <label className="flex items-center gap-1.5 text-[13px] font-semibold text-text-sec mb-2">
                  標題 <span className="text-[11px] font-bold text-red">*</span>
                </label>
                <input
                  maxLength={200}
                  value={f.title}
                  onChange={(e) => f.setTitle(e.target.value)}
                  className="w-full px-4 py-3 rounded-[10px] text-sm outline-none text-text"
                  style={{
                    border: `1.5px solid ${f.title ? T.border : '#fca5a5'}`,
                    background: '#fafafa',
                  }}
                  placeholder="請簡短描述異常情況，例如：DICOM 影像載入失敗"
                />
                <div className="text-[11px] text-text-muted mt-1.5">
                  清楚的標題有助於快速識別問題 ({f.title.length}/200)
                </div>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[13px] font-semibold text-text-sec mb-2">
                  嚴重程度 <span className="text-[11px] font-bold text-red">*</span>
                </label>
                <div className="flex gap-2.5">
                  {(['critical', 'high', 'medium', 'low'] as Severity[]).map((v) => (
                    <SeverityOption key={v} value={v} selected={f.severity} onClick={f.setSeverity} />
                  ))}
                </div>
              </div>
              <ReportFields f={f} />
            </div>
          </div>

          <div
            className="bg-white overflow-hidden mb-4"
            style={{
              border: `1px solid ${T.border}`,
              borderRadius: 12,
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            }}
          >
            <CardHeader
              icon={<FileTextIcon width={14} height={14} />}
              title="問題描述"
              required
              hint="純文字"
            />
            <div className="px-5 py-4">
              <PlainEditor value={f.description} onChange={f.setDescription} minHeight={180} />
              {f.description && !f.hasDescription && <p className="text-sm text-red mt-1">請填寫問題描述</p>}
            </div>
          </div>

          <div
            className="bg-white overflow-hidden mb-4"
            style={{
              border: `1px solid ${T.border}`,
              borderRadius: 12,
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            }}
          >
            <CardHeader
              icon={<TriangleIcon width={14} height={14} />}
              title="相關設定參數"
              hint="選填 — 點選與此異常相關的參數"
            />
            <div className="px-5 py-4">
              <ParamSelector
                selected={f.relatedConfigKey}
                onChange={f.setRelatedConfigKey}
                config={config}
              />
              {f.relatedConfigKey && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="text-[11px] text-text-muted self-center">已選：</span>
                  <span
                    className="font-mono text-[11px] flex items-center gap-1"
                    style={{
                      color: T.accentStrong,
                      background: T.accentBg,
                      border: `1px solid ${T.accentBorder}`,
                      padding: '3px 8px',
                      borderRadius: 5,
                    }}
                  >
                    {f.relatedConfigKey}
                    <span
                      onClick={() => f.setRelatedConfigKey('')}
                      className="cursor-pointer text-text-muted text-[13px] leading-none"
                    >
                      ×
                    </span>
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            className="bg-white overflow-hidden mb-6"
            style={{
              border: `1px solid ${T.border}`,
              borderRadius: 12,
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            }}
          >
            <CardHeader
              icon={<PaperclipIcon width={14} height={14} />}
              title="附件"
              hint="選填 — 截圖、日誌檔案等"
            />
            <div className="px-5 py-4">
              <AttachmentCard
                files={f.files}
                onAdd={f.addFiles}
                onRemove={f.removeFile}
                warning={f.uploadWarning}
              />
            </div>
          </div>

          {f.error && (
            <div
              className="rounded-[10px] px-4 py-3 mb-4 text-[13px]"
              style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
            >
              送出失敗：{f.error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pb-8">
            <button
              onClick={onCancel}
              className="px-6 py-2.5 bg-white text-text-sec rounded-[10px] text-[13px] font-semibold cursor-pointer"
              style={{ border: `1px solid ${T.border}` }}
            >
              取消
            </button>
            <button
              onClick={f.submit}
              disabled={!submitEnabled}
              className="px-8 py-3 text-white border-0 rounded-[10px] text-sm font-bold transition-all duration-200"
              style={{
                background: submitEnabled ? T.primary : '#94a3b8',
                cursor: submitEnabled ? 'pointer' : 'not-allowed',
                boxShadow: submitEnabled ? '0 4px 14px rgba(15,23,42,0.3)' : 'none',
              }}
            >
              {f.submitting ? '送出中…' : '送出回報'}
            </button>
          </div>
        </fieldset>
      </main>
    </div>
  );
}

function IssueCreateMobile({ f, config, step, setStep, onNav, onLogout, isAdmin, onAdminClick }: FormProps & {
  step: Step;
  setStep: React.Dispatch<React.SetStateAction<Step>>;
}) {
  const totalSteps = 3;
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const [invalid, setInvalid] = useState<Step | null>(null);

  const canSubmit = !!(f.title.trim() && f.hasDescription) && !f.submitting;
  const proceed = () => {
    if (!f.title.trim()) {
      setInvalid(1);
      setStep(1);
      titleRef.current?.focus();
      return;
    }
    if (step >= 2 && !f.hasDescription) {
      setInvalid(2);
      setStep(2);
      descriptionRef.current?.focus();
      return;
    }
    setInvalid(null);
    if (step < totalSteps) setStep((s) => (s + 1) as 1 | 2 | 3);
    else if (canSubmit) f.submit();
  };

  return (
    <div className="w-full h-full flex flex-col bg-bg font-sans">
      <TopBar />
      <NavHeader
        active="issues"
        onNav={onNav}
        onLogout={onLogout}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
        mobile
      />

      <div
        className="bg-white px-4 py-3 flex-shrink-0"
        style={{ borderBottom: `1px solid ${T.border}` }}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[13px] font-bold text-text">新增異常回報</span>
          <span className="text-[11px] text-text-muted">
            {step}/{totalSteps}
          </span>
        </div>
        <div className="bg-bg rounded h-1 overflow-hidden">
          <div
            className="h-full bg-primary rounded transition-[width] duration-300 ease"
            style={{ width: `${(step / totalSteps) * 100}%` }}
          />
        </div>
        <div className="flex justify-between mt-1.5">
          {['基本資訊', '問題描述', '參數與附件'].map((s, i) => (
            <span
              key={s}
              className="text-[10px]"
              style={{
                color: i + 1 <= step ? T.primary : T.textMuted,
                fontWeight: i + 1 <= step ? 600 : 400,
              }}
            >
              {s}
            </span>
          ))}
        </div>
      </div>

      <main key={step} className="flex-1 overflow-y-auto p-4">
        {step === 1 && (
          <>
            <div className="mb-4">
              <label className="block text-[13px] font-semibold text-text-sec mb-1.5">
                標題 <span className="text-red text-[11px]">*</span>
              </label>
              <input
                ref={titleRef}
                maxLength={200}
                aria-label="標題"
                aria-invalid={invalid === 1 && !f.title.trim()}
                value={f.title}
                onChange={(e) => f.setTitle(e.target.value)}
                className="w-full px-3.5 py-3 rounded-[10px] text-[15px] outline-none text-text"
                style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                placeholder="請簡短描述異常情況"
              />
              {invalid === 1 && !f.title.trim() && <p role="alert" className="text-sm text-red mt-1">請輸入標題</p>}
              <div className="text-[11px] text-text-muted mt-1">{f.title.length}/200 字元</div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-text-sec mb-2.5">
                嚴重程度 <span className="text-red text-[11px]">*</span>
              </label>
              <div className="flex flex-col gap-2">
                {(['critical', 'high', 'medium', 'low'] as Severity[]).map((v) => {
                  const opt = sevStyle[v];
                  const isOn = f.severity === v;
                  return (
                    <button
                      key={v}
                      onClick={() => f.setSeverity(v)}
                      className="flex items-center gap-3 cursor-pointer text-left transition-all duration-150"
                      style={{
                        padding: '12px 14px',
                        border: `1.5px solid ${isOn ? opt.color : T.border}`,
                        borderRadius: 10,
                        background: isOn ? opt.bg : T.surface,
                      }}
                    >
                      <div
                        className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center"
                        style={{
                          border: `2px solid ${opt.color}`,
                          background: isOn ? opt.color : 'transparent',
                        }}
                      >
                        {isOn && <span className="text-white text-[10px] font-black">✓</span>}
                      </div>
                      <div>
                        <div className="text-[13px] font-semibold mb-0.5" style={{ color: opt.color }}>
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-text-muted">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <ReportFields f={f} />
          </>
        )}

        {step === 2 && (
          <div>
            <label className="block text-[13px] font-semibold text-text-sec mb-2">
              問題描述 <span className="text-red text-[11px]">*</span>
            </label>
            <textarea
              ref={descriptionRef}
              maxLength={5000}
              aria-label="問題描述"
              aria-invalid={invalid === 2 && !f.hasDescription}
              value={f.description}
              onChange={(e) => f.setDescription(e.target.value)}
              className="w-full px-3.5 py-3 rounded-[10px] text-sm font-mono outline-none text-text resize-none leading-[1.7]"
              style={{ border: `1.5px solid ${T.border}`, background: '#fafafa', minHeight: 200 }}
              placeholder={`請描述異常情況...\n\n重現步驟：\n1. \n2. \n\n預期行為：\n\n實際行為：`}
            />
            <InsertSteps value={f.description} onChange={f.setDescription} />
            {invalid === 2 && !f.hasDescription && <p role="alert" className="text-sm text-red mt-1">請填寫問題描述</p>}
            <div
              className="mt-2 px-3 py-2.5 bg-bg rounded-lg"
              style={{ border: `1px solid ${T.border}` }}
            >
              <div className="text-[11px] font-semibold text-text-muted mb-1">💡 填寫技巧</div>
              <div className="text-[11px] text-text-muted leading-[1.6]">
                請描述問題的重現步驟、預期行為和實際行為，這有助於快速定位問題。
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <fieldset disabled={f.submitting} className="min-w-0 disabled:pointer-events-none">
            <label className="block text-[13px] font-semibold text-text-sec mb-2">
              相關設定參數{' '}
              <span className="text-[11px] font-normal text-text-muted">(選填)</span>
            </label>
            <ParamSelector
              selected={f.relatedConfigKey}
              onChange={f.setRelatedConfigKey}
              config={config}
            />
            {f.relatedConfigKey && (
              <div className="mt-3">
                <div className="text-[11px] font-semibold text-text-muted mb-1.5">已選擇：</div>
                <span
                  className="font-mono text-[11px] inline-flex items-center gap-1"
                  style={{
                    color: T.accentStrong,
                    background: T.accentBg,
                    border: `1px solid ${T.accentBorder}`,
                    padding: '3px 8px',
                    borderRadius: 5,
                  }}
                >
                  {f.relatedConfigKey}
                  <span
                    onClick={() => f.setRelatedConfigKey('')}
                    className="cursor-pointer text-text-muted text-[13px] leading-none"
                  >
                    ×
                  </span>
                </span>
              </div>
            )}
            <div className="mt-5">
              <div className="text-[13px] font-semibold text-text-sec mb-2">附件（選填）</div>
              <AttachmentCard files={f.files} onAdd={f.addFiles} onRemove={f.removeFile} warning={f.uploadWarning} />
            </div>
            <div
              className="mt-5 bg-bg p-3.5 rounded-[10px]"
              style={{ border: `1px solid ${T.border}` }}
            >
              <div className="text-xs font-bold text-text-sec mb-2.5">📋 送出前確認</div>
              <div className="flex flex-col gap-2">
                <div className="flex gap-2.5 text-xs">
                  <span className="text-text-muted w-[60px] flex-shrink-0">標題</span>
                  <span className="text-text font-medium flex-1">
                    {f.title || '（未填寫）'}
                  </span>
                </div>
                <div className="flex gap-2.5 text-xs">
                  <span className="text-text-muted w-[60px] flex-shrink-0">嚴重度</span>
                  <span className="font-bold" style={{ color: sevStyle[f.severity].color }}>
                    {sevStyle[f.severity].label}
                  </span>
                </div>
                <div className="flex gap-2.5 text-xs">
                  <span className="text-text-muted w-[60px] flex-shrink-0">描述</span>
                  <span style={{ color: f.description ? T.text : T.textMuted }}>
                    {f.description.length > 40 ? `${f.description.slice(0, 40)}…` : f.description || '（未填寫）'}
                  </span>
                </div>
                {f.relatedConfigKey && (
                  <div className="flex gap-2.5 text-xs">
                    <span className="text-text-muted w-[60px] flex-shrink-0">參數</span>
                    <span className="font-mono text-text">{f.relatedConfigKey}</span>
                  </div>
                )}
              </div>
            </div>
            {f.error && (
              <div
                className="mt-3 rounded-[8px] px-3 py-2 text-xs"
                style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
              >
                送出失敗：{f.error}
              </div>
            )}
          </fieldset>
        )}
      </main>

      <div
        className="bg-white px-4 py-3 flex gap-2.5 flex-shrink-0"
        style={{ borderTop: `1px solid ${T.border}` }}
      >
        {step > 1 && (
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3)}
            disabled={f.submitting}
            className="px-5 py-3 bg-white text-text-sec rounded-[10px] text-sm font-semibold cursor-pointer"
            style={{ border: `1px solid ${T.border}` }}
          >
            ← 上一步
          </button>
        )}
        <button
          onClick={proceed}
          disabled={f.submitting}
          className="flex-1 py-3 text-white border-0 rounded-[10px] text-sm font-bold transition-all duration-200"
          style={{
            background: step < totalSteps || canSubmit ? T.primary : '#94a3b8',
            cursor: step < totalSteps || canSubmit ? 'pointer' : 'not-allowed',
          }}
        >
          {step < totalSteps ? '下一步 →' : f.submitting ? '送出中…' : '送出回報'}
        </button>
      </div>
    </div>
  );
}

export default function IssueCreate(props: Props) {
  const isMobile = useIsMobile();
  const [step, setStep] = useState<Step>(1);
  const f = useIssueForm(props.onDone, () => setStep(1));
  const { data: config } = useApi(fetchConfig, []);
  useEffect(() => {
    if (!props.source) return;
    const { article, version, query } = props.source;
    if (article) f.updateContext({article_slug: article});
    if (version) f.updateContext({affected_version: version});
    if (query && !f.title) f.setTitle(query.slice(0, 200));
    setStep(1);
    props.onConsumed?.();
  }, [props.source]);
  const dirty = !!(Object.values(f.context).some(Boolean) || f.title || f.description || f.files.length || f.severity !== 'medium' || step > 1);
  const keep = f.submitting || (f.submittedId ? f.failed.length > 0 : dirty);
  useEffect(() => { props.onDraft?.(keep); }, [props.onDraft, keep]);
  if (props.visible === false) return null;
  if (f.submittedId) return <SubmissionResult {...props} f={f} mobile={isMobile} />;
  return isMobile
    ? <IssueCreateMobile {...props} f={f} config={config} step={step} setStep={setStep} />
    : <IssueCreateDesktop {...props} f={f} config={config} />;
}
