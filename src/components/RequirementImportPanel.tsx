import { useRef, useState } from 'react';
import { T, priStyle, reqmtStatusOf, softwareOf } from '../tokens';
import { Badge } from './Badge';
import { LoadingState } from './States';
import {
  previewRequirementImport,
  commitRequirementImport,
  type ImportRow,
  type RequirementImportReport,
  type RequirementImportResult,
} from '../api';
import {
  Card,
  Notice,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatTile,
  XlsxDropZone,
  errMsg,
} from './AdminUploadParts';

const NEW_ROWS_PREVIEW = 20;
const SOFTWARE_CHOICES = ['human', 'vet', 'viewer', 'hcr'] as const;

const statusLabel = (s: string) => reqmtStatusOf(s).label;

function SectionTitle({ children, hint }: { children: string; hint?: string }) {
  return (
    <div className="mt-5 mb-2">
      <div className="text-[13px] font-bold text-text">{children}</div>
      {hint && (
        <div className="text-[11px] mt-0.5 leading-[1.6]" style={{ color: T.textMuted }}>
          {hint}
        </div>
      )}
    </div>
  );
}

/** 週次表一頁混有多種軟體，由管理員在預覽逐筆確認 */
function SoftwarePicker({ row, onPick }: { row: ImportRow; onPick: (ref: string, software: string) => void }) {
  if (!row.software_from || row.software_from === 'sheet') return null;
  const unknown = !row.software;
  return (
    <div className="flex items-center gap-2 flex-wrap mt-1.5 text-[12px]" style={{ color: T.textSec }}>
      <select
        aria-label={`${row.sheet} 第 ${row.excel_row} 列的軟體`}
        value={row.software}
        onChange={(e) => onPick(row.ref, e.target.value)}
        className="bg-white p-1.5 rounded-[6px] cursor-pointer"
        style={{ border: `1px solid ${unknown ? T.amber : T.border}`, color: T.text }}
      >
        {unknown && <option value="">請選擇軟體</option>}
        {SOFTWARE_CHOICES.map((sw) => (
          <option key={sw} value={sw}>{softwareOf(sw)?.label}</option>
        ))}
      </select>
      {row.software_from === 'guess' && <span style={{ color: T.amber }}>依版號推定，請確認</span>}
      {unknown && <span style={{ color: T.amber }}>「測試版本」沒有寫明</span>}
    </div>
  );
}

function RowMeta({ row }: { row: ImportRow }) {
  const sw = softwareOf(row.software);
  const p = priStyle[row.priority];
  const s = reqmtStatusOf(row.status);
  return (
    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
      {sw && (
        <Badge size="sm" color={sw.color} bg={sw.bg} border={sw.border}>
          {sw.label}
        </Badge>
      )}
      <Badge size="sm" color={p.color} bg={p.bg} border={p.border}>
        優先 {p.label}
      </Badge>
      <Badge size="sm" color={s.color} bg={s.bg} border={s.border}>
        {s.label}
      </Badge>
      <span className="text-[11px]" style={{ color: T.textMuted }}>
        {[
          row.requester && `來源 ${row.requester}`,
          row.submitted_date && `提出 ${row.submitted_date}`,
          row.software_version && `軟體版本 ${row.software_version}`,
          row.target_version && `發布版本 ${row.target_version}`,
          row.dev_id,
          row.desired_date && `希望完成 ${row.desired_date}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </div>
  );
}

/** 「人醫 第 12 列」—— 多分頁時必須帶分頁名稱才能定位 */
function RefTag({ sheet, row }: { sheet: string; row: number }) {
  return (
    <span className="text-[11px] font-bold font-mono flex-shrink-0" style={{ color: T.textMuted }}>
      {sheet} 第 {row} 列
    </span>
  );
}

function Report({
  report,
  include,
  onToggle,
  onSoftware,
}: {
  report: RequirementImportReport;
  include: Set<string>;
  onToggle: (ref: string) => void;
  onSoftware: (ref: string, software: string) => void;
}) {
  const [showAllNew, setShowAllNew] = useState(false);
  const changedDups = report.duplicates;
  const newRows = showAllNew ? report.new : report.new.slice(0, NEW_ROWS_PREVIEW);
  const oldWeeks = report.notes.filter((n) => n.old_week);
  const notes = report.notes.filter((n) => !n.old_week);
  const unknown = [...report.new, ...report.similar.map((s) => s.row)]
    .filter((r) => r.software_from === 'unknown');

  return (
    <>
      <div className="text-[12px] break-all" style={{ color: T.textMuted }}>
        {report.source_file} · 讀入 {report.rows_total + report.skipped_rows} 列 · 略過 {report.skipped_rows} 列 · 有效 {report.rows_total} 筆 · 資料庫現有 {report.existing_total} 筆
      </div>
      {report.sheets.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mt-2 text-[12px]" style={{ color: T.textSec }}>
          <span>分頁對應軟體：</span>
          {report.sheets.map((sh) => {
            const sw = softwareOf(sh.software);
            return (
              <span key={sh.sheet + sh.software} className="inline-flex items-center gap-1">
                「{sh.sheet}」→
                {sw ? (
                  <Badge size="sm" color={sw.color} bg={sw.bg} border={sw.border}>
                    {sw.label}
                  </Badge>
                ) : (
                  '未指定'
                )}
                <span style={{ color: T.textMuted }}>{sh.rows} 列</span>
              </span>
            );
          })}
        </div>
      )}
      {oldWeeks.length > 0 && (
        <Notice tone="info">
          只匯入最新的週次。較舊的 {oldWeeks.map((n) => n.sheet).join('、')} 不會匯入。
        </Notice>
      )}
      {unknown.length > 0 && (
        <Notice tone="info">
          有 {unknown.length} 筆無法判斷軟體（第 {unknown.map((r) => r.excel_row).join('、')} 列），請在下方選擇。沒有選的會以「未指定」匯入。
        </Notice>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
        <StatTile label="將新增" value={report.new.length} color={T.green} />
        <StatTile label="已存在（略過）" value={report.duplicates.length} color={T.textSec} />
        <StatTile label="待確認" value={report.similar.length} color={T.amber} />
        <StatTile
          label="提示（未猜測）"
          value={report.warnings.length + notes.length}
          color={T.amber}
        />
      </div>

      {report.similar.length > 0 && (
        <>
          <SectionTitle hint="跨產品同文或相似度達 85% 的項目預設略過。確認需要分開追蹤才勾選，已存在的需求會保留原進度。">
            待確認
          </SectionTitle>
          {report.similar.map(({ row, existing, score, reason }) => {
            const checked = include.has(row.ref);
            return (
              <div key={row.ref} className="mb-2">
                <label
                  className="block rounded-[8px] px-3 py-2.5 cursor-pointer"
                  style={{
                    background: checked ? T.accentBg : T.surface,
                    border: `1px solid ${checked ? T.accentBorder : T.border}`,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggle(row.ref)}
                      className="w-4 h-4 cursor-pointer accent-[#3b82f6]"
                    />
                    <span className="text-[12px] font-semibold text-text">一併匯入</span>
                    <span className="ml-auto flex items-center gap-2">
                      <RefTag sheet={row.sheet} row={row.excel_row} />
                      <Badge size="sm" color={T.amber} bg={T.amberBg} border={T.amberBorder}>
                        {/* 無條件捨去：只差一個字的內容不應顯示成 100% */}
                        {reason === 'cross_product' ? '跨產品同文' : `相似度 ${Math.min(99, Math.floor(score * 100))}%`}
                      </Badge>
                    </span>
                  </div>
                  <div className="grid md:grid-cols-2 gap-2 mt-2">
                    {(
                      [
                        [`待匯入 · ${softwareOf(row.software)?.label || '未指定產品'}`, row.content],
                        [`${existing.ref || "既有需求"} · ${softwareOf(existing.software)?.label || "未指定產品"}（${statusLabel(existing.status)}）`, existing.content],
                      ] as [string, string][]
                    ).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-[6px] px-2.5 py-2 text-[12px] leading-[1.6]"
                        style={{ background: T.bg, border: `1px solid ${T.borderLight}` }}
                      >
                        <div className="text-[10px] font-bold mb-0.5" style={{ color: T.textMuted }}>
                          {k}
                        </div>
                        <div className="text-text whitespace-pre-wrap break-words">{v}</div>
                      </div>
                    ))}
                  </div>
                </label>
                <SoftwarePicker row={row} onPick={onSoftware} />
              </div>
            );
          })}
        </>
      )}

      {report.new.length > 0 && (
        <>
          <SectionTitle>將新增的需求</SectionTitle>
          {newRows.map((row) => (
            <div
              key={row.ref}
              className="rounded-[8px] px-3 py-2.5 mb-2"
              style={{ border: `1px solid ${T.border}` }}
            >
              <div className="flex gap-2 items-start">
                <RefTag sheet={row.sheet} row={row.excel_row} />
                <div className="text-[13px] text-text leading-[1.6] line-clamp-2 break-words min-w-0">
                  {row.content || '（無內容）'}
                </div>
              </div>
              <RowMeta row={row} />
              <SoftwarePicker row={row} onPick={onSoftware} />
            </div>
          ))}
          {report.new.length > NEW_ROWS_PREVIEW && (
            <button
              onClick={() => setShowAllNew((v) => !v)}
              className="text-[12px] font-semibold bg-transparent border-0 cursor-pointer p-0"
              style={{ color: T.accent }}
            >
              {showAllNew ? '收合' : `顯示全部 ${report.new.length} 筆`}
            </button>
          )}
        </>
      )}

      {notes.length > 0 && (
        <>
          <SectionTitle hint="若要匯入，請指定軟體或將分頁改名為「人醫」等已知名稱，並在第一列加入「內容」欄。">
            略過的分頁
          </SectionTitle>
          <ul
            className="rounded-[8px] px-3 py-2 text-[12px] leading-[1.8]"
            style={{ background: T.amberBg, border: `1px solid ${T.amberBorder}`, color: T.textSec }}
          >
            {notes.map((n) => (
              <li key={n.sheet}>
                「{n.sheet}」：{n.message}
                {n.unknown && !n.mappable && '。缺少「內容」或「需求標題」表頭，請修正後重新上傳。'}
              </li>
            ))}
          </ul>
        </>
      )}

      {report.warnings.length > 0 && (
        <>
          <SectionTitle hint="系統不做猜測：無法對應的進度一律為「未評估」、無法解析的日期留白、檔案內重複的列以第一次出現的為準。匯入後可在需求管理頁修正。">
            列提示
          </SectionTitle>
          <ul
            className="rounded-[8px] px-3 py-2 text-[12px] leading-[1.8] max-h-[260px] overflow-y-auto"
            style={{ background: T.amberBg, border: `1px solid ${T.amberBorder}`, color: T.textSec }}
          >
            {report.warnings.map((w, i) => (
              <li key={`${w.ref}-${w.field}-${i}`}>
                <span className="font-mono font-bold" style={{ color: T.textMuted }}>
                  {w.sheet} 第 {w.excel_row} 列
                </span>
                ：{w.message}
              </li>
            ))}
          </ul>
        </>
      )}

      {changedDups.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer text-[13px] font-bold text-text select-none">
            同產品同文，已略過（{changedDups.length}）
          </summary>
          <div className="text-[11px] mt-1 mb-2 leading-[1.6]" style={{ color: T.textMuted }}>
            App 是主檔，匯入不會修改既有需求。若 Excel 的資訊較新，請到需求管理頁手動調整。
          </div>
          <ul
            className="rounded-[8px] px-3 py-2 text-[12px] leading-[1.7] max-h-[260px] overflow-y-auto"
            style={{ background: T.bg, border: `1px solid ${T.border}`, color: T.textSec }}
          >
            {changedDups.map((d) => (
              <li key={d.row.ref} className="mb-1.5">
                <span className="font-mono font-bold" style={{ color: T.textMuted }}>
                  {d.row.sheet} 第 {d.row.excel_row} 列
                </span>{' '}
                <span className="text-text">{d.row.content.slice(0, 40)}</span>
                {!!d.diffs.length && <div>差異：{d.diffs.join('；')}</div>}
                {d.row.software_from === 'manual' && <SoftwarePicker row={d.row} onPick={onSoftware} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** 後台：上傳需求 Excel。先預覽比對結果（不寫入），確認後只新增資料。 */
export default function RequirementImportPanel({
  onOpenRequirements,
}: {
  onOpenRequirements: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<RequirementImportReport | null>(null);
  const [include, setInclude] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RequirementImportResult | null>(null);
  const seq = useRef(0);

  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rowSoftware, setRowSoftware] = useState<Record<string, string>>({});
  const pick = async (f: File, next: Record<string, string> = {}, rows: Record<string, string> = {}) => {
    const id = ++seq.current;
    // 只改一列的軟體時保留畫面，避免捲動位置跳掉
    const keep = Object.keys(rows).length > 0;
    setFile(f);
    if (!keep) setReport(null);
    if (!keep) setInclude(new Set());
    setError(null);
    setResult(null);
    setBusy('preview');
    try {
      const r = await previewRequirementImport(f, next, rows);
      if (id !== seq.current) return;
      setRowSoftware(rows);
      // 已勾選的待確認項目保留；軟體剛改過的那一列比對結果已不同，要重新確認
      setInclude((prev) => new Set(r.similar.map((s) => s.row.ref)
        .filter((ref) => prev.has(ref) && rows[ref] === rowSoftware[ref])));
      setMapping({
        ...Object.fromEntries(r.notes.filter(n => n.mappable).map(n => [n.sheet, ''])),
        ...next,
      });
      setReport(r);
    } catch (e) {
      if (id === seq.current) {
        setError(errMsg(e));
        if (!keep) setFile(null);
      }
    } finally {
      if (id === seq.current) setBusy(null);
    }
  };

  const toggle = (ref: string) =>
    setInclude((prev) => {
      const next = new Set(prev);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });

  const cancel = () => {
    seq.current++;
    setFile(null);
    setReport(null);
    setInclude(new Set());
    setError(null);
    setBusy(null);
  };

  const confirm = async () => {
    if (!file || !report) return;
    const id = ++seq.current;
    setBusy('save');
    setError(null);
    try {
      const res = await commitRequirementImport(file, [...include].sort(), mapping, report.new.map(r => r.ref), rowSoftware);
      if (id !== seq.current) return;
      setResult(res);
      setFile(null);
      setReport(null);
      setInclude(new Set());
    } catch (e) {
      if (id === seq.current) setError(errMsg(e));
    } finally {
      if (id === seq.current) setBusy(null);
    }
  };

  const toCreate = report ? report.new.length + include.size : 0;

  return (
    <div className="max-w-[860px]">
      <PanelHeader
        title="需求匯入"
        subtitle="上傳客戶需求或每周預計完成需求 Excel 來新增需求。App 是主檔：匯入只會新增資料，不會修改或刪除既有需求；之後的進度、負責人、預計完成日請在需求管理頁維護。"
      />

      {result && (
        <Notice tone="success">
          已從「{result.source_file}」新增 {result.created} 筆需求。
          {result.skipped_duplicate > 0 && <>已存在的 {result.skipped_duplicate} 筆未匯入。</>}
          {result.skipped_similar > 0 && <>未勾選的待確認項目 {result.skipped_similar} 筆未匯入。</>}{' '}
          {result.skipped_rows > 0 && <>另略過 {result.skipped_rows} 列。</>}
          <button
            onClick={onOpenRequirements}
            className="font-bold underline bg-transparent border-0 cursor-pointer p-0"
            style={{ color: 'inherit' }}
          >
            前往需求管理
          </button>
        </Notice>
      )}

      <div className="mt-4">
        <XlsxDropZone
          file={file}
          disabled={busy === 'save'}
          onPick={pick}
          hint="讀取所有分頁，分頁名稱決定軟體（人醫/Human、獸醫/Vet、HCR、Viewer）。必須有「內容」或「需求標題」欄；提出日期、優先程度、版本、進度、開發編號依表頭名稱對應，其他欄位忽略。分頁名稱是週次（例如 1221-115）時，只匯入最新一週。"
        />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {busy === 'preview' && !report && <LoadingState label="讀取檔案、比對既有需求中…" />}

      {report && file && (
        <Card className="mt-4">
          <div className="text-[13px] font-bold text-text mb-0.5">匯入前確認</div>
          <fieldset disabled={busy !== null}>
            {Object.keys(mapping).length > 0 && <div className="bg-amber-50 rounded-lg p-3 my-3 text-xs">
              <p>以下分頁無法從名稱判斷產品。變更選項會重新預覽，請重新勾選待確認項目。</p>
              {Object.entries(mapping).map(([sheet, value]) =>
                <label key={sheet} className="flex items-center gap-3 mt-2">
                  <span className="break-all">{sheet}</span>
                  <select className="bg-white p-1.5 rounded border border-border" value={value}
                    aria-label={sheet + ' 的軟體'} onChange={e => pick(file, {...mapping, [sheet]: e.target.value})}>
                    <option value="">略過這張分頁</option>
                    {['human','vet','viewer','hcr'].map(sw =>
                      <option key={sw} value={sw}>{softwareOf(sw)?.label}</option>)}
                  </select>
                </label>)}
            </div>}
            <Report
              report={report}
              include={include}
              onToggle={toggle}
              onSoftware={(ref, software) => pick(file, mapping, { ...rowSoftware, [ref]: software })}
            />
          </fieldset>
          {toCreate === 0 && (
            <Notice tone="info">
              沒有需要新增的資料。{report.similar.length > 0 && '如要匯入待確認的列，請勾選後再確認。'}
            </Notice>
          )}
          <div className="flex gap-2 mt-4 flex-wrap">
            <PrimaryButton onClick={confirm} disabled={busy !== null || toCreate === 0}>
              {busy === 'save' ? '匯入中…' : busy === 'preview' ? '重新比對中…' : `確認匯入 ${toCreate} 筆`}
            </PrimaryButton>
            <SecondaryButton onClick={cancel} disabled={busy === 'save'}>
              取消
            </SecondaryButton>
          </div>
        </Card>
      )}
    </div>
  );
}
