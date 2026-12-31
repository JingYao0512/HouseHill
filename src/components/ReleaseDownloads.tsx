import { useEffect, useId, useRef, useState } from 'react';
import {
  ApiError, MAX_DOWNLOADS, MAX_DOWNLOAD_NAME, fetchVersion, saveReleaseDownloads,
  type DownloadLink, type ReleaseVersionListItem,
} from '../api';
import { charCount } from '../requirementForm';
import { T, softwareStyle } from '../tokens';
import { errMsg } from './AdminUploadParts';
import Dialog, { DialogButton } from './Dialog';
import { DownloadIcon } from './icons';
import { FieldError, INPUT_CLS } from './RequirementFields';

/** 版本卡上的下載按鈕；沒有設定連結的版本，任何人都看不到這一列。 */
export function VersionDownloads({ version, links }: { version: string; links: DownloadLink[] }) {
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-2">
      {links.map((link) => (
        <a
          key={link.name}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          title={link.url}
          aria-label={`下載 ${link.name}，${version}（在新分頁開啟）`}
          className="inline-flex items-center gap-1.5 max-w-full px-3 py-1.5 text-[13px] font-semibold rounded-[8px] hover:underline"
          style={{
            color: T.accentStrong, background: T.accentBg, border: `1px solid ${T.accentBorder}`, overflowWrap: 'anywhere',
          }}
        >
          <DownloadIcon width={14} height={14} className="flex-shrink-0" aria-hidden />
          <span className="min-w-0">下載 {link.name}</span>
        </a>
      ))}
    </div>
  );
}

type Row = DownloadLink & { id: number };

const isHttps = (url: string) => /^https:\/\//i.test(url);

function rowErrors(row: Row): Partial<DownloadLink> {
  const errors: Partial<DownloadLink> = {};
  const count = charCount(row.name);
  if (!count) errors.name = '請填寫名稱。';
  else if (count > MAX_DOWNLOAD_NAME) errors.name = `名稱最多 ${MAX_DOWNLOAD_NAME} 字，目前 ${count} 字。`;
  if (!row.url.trim()) errors.url = '請貼上網址。';
  else if (!isHttps(row.url.trim())) errors.url = '網址必須以 https:// 開頭。';
  return errors;
}

/**
 * 逐一設定各版本的下載連結（admin）。儲存時取代所選版本的全部連結，清空就是移除；
 * 儲存後視窗不關，可以接著設定下一個版本。
 */
export function DownloadLinksDialog({ versions, initial, linksOf, onChanged, onClose }: {
  versions: ReleaseVersionListItem[];
  /** 一開始選的版本 */
  initial: ReleaseVersionListItem;
  linksOf: (version: ReleaseVersionListItem) => DownloadLink[];
  /** 已儲存，或發現別人改過而重新載入 */
  onChanged: (slug: string, links: DownloadLink[]) => void;
  onClose: () => void;
}) {
  const id = useId();
  const nextId = useRef(0);
  const toRows = (from: DownloadLink[]): Row[] =>
    (from.length ? from : [{ name: '', url: '' }]).map((link) => ({ ...link, id: nextId.current++ }));
  const [version, setVersion] = useState(initial);
  const [base, setBase] = useState(() => linksOf(initial));
  const [rows, setRows] = useState<Row[]>(() => toRows(base));
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState('');

  // 開啟時游標在版本選單，新增一列時移到該列的名稱
  const [focusRow, setFocusRow] = useState<number | null>(null);
  useEffect(() => {
    document.getElementById(focusRow === null ? `${id}-version` : `${id}-name-${focusRow}`)?.focus();
  }, [id, focusRow]);

  // 兩格都空白的列視為沒有填，不必先移除
  const filled = rows.filter((r) => r.name.trim() || r.url.trim());
  const result = filled.map((r) => ({ name: r.name.trim(), url: r.url.trim() }));
  const dirty = JSON.stringify(result) !== JSON.stringify(base.map(({ name, url }) => ({ name, url })));

  const clearMessage = () => {
    setNotice('');
    if (!conflict) setFailed('');
  };
  const change = (row: Row, patch: Partial<DownloadLink>) => {
    setRows(rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
    clearMessage();
  };
  const add = () => {
    const [row] = toRows([]);
    setRows([...rows, row]);
    setFocusRow(row.id);
  };
  const canLeave = () =>
    !busy && (!dirty || window.confirm(`放棄 ${version.version} 尚未儲存的修改？`));
  const close = () => {
    if (canLeave()) onClose();
  };
  /** 顯示某個版本目前保存的連結，清掉前一次的訊息 */
  const show = (links: DownloadLink[], message = '') => {
    setBase(links);
    setRows(toRows(links));
    setChecked(false);
    setConflict(false);
    setFailed('');
    setNotice(message);
  };
  const pick = (slug: string) => {
    const next = versions.find((v) => v.slug === slug);
    if (!next || !canLeave()) return;
    setVersion(next);
    show(linksOf(next));
  };

  const save = async () => {
    setChecked(true);
    const bad = filled.find((r) => Object.keys(rowErrors(r)).length);
    if (bad) {
      document.getElementById(`${id}-${rowErrors(bad).name ? 'name' : 'url'}-${bad.id}`)?.focus();
      return;
    }
    setBusy(true);
    setFailed('');
    try {
      const saved = (await saveReleaseDownloads(version.slug, result, base)).downloads;
      onChanged(version.slug, saved);
      show(saved, saved.length
        ? `已儲存，${version.version} 會顯示 ${saved.length} 個下載按鈕。`
        : `已儲存，${version.version} 不顯示下載按鈕。`);
    } catch (e) {
      setConflict(e instanceof ApiError && e.status === 409);
      setFailed(errMsg(e));
    }
    setBusy(false);
  };

  /** 換成別人改過的內容，再放回自己剛才新增或修改的項目 */
  const loadLatest = async () => {
    setBusy(true);
    try {
      const latest = (await fetchVersion(version.slug)).downloads ?? [];
      const mine = result.filter((r) => !base.some((b) => b.name === r.name && b.url === r.url));
      onChanged(version.slug, latest);
      setBase(latest);
      setRows(toRows([
        ...latest.map((l) => mine.find((m) => m.name === l.name) ?? l),
        ...mine.filter((m) => !latest.some((l) => l.name === m.name)),
      ]));
      setConflict(false);
      setFailed('');
      setNotice('已載入最新連結，並保留你剛才新增或修改的項目。請確認後再儲存。');
    } catch (e) {
      setFailed(errMsg(e));
    }
    setBusy(false);
  };

  return (
    <Dialog title="設定下載連結" onClose={close} footer={
      <>
        {/* 放在固定的按鈕列，連結很多時也看得到 */}
        {failed && (
          <p role="alert" className="w-full text-xs text-red font-semibold leading-[1.6] m-0">
            {failed}{conflict && '載入最新連結時，會保留你剛才新增或修改的項目。'}
          </p>
        )}
        {notice && <p role="status" className="w-full text-xs text-green font-semibold leading-[1.6] m-0">{notice}</p>}
        <DialogButton onClick={close}>關閉</DialogButton>
        {conflict
          ? <DialogButton kind="primary" busy={busy} onClick={loadLatest}>載入最新連結</DialogButton>
          : <DialogButton kind="primary" busy={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</DialogButton>}
      </>
    }>
      <p className="text-xs text-text-sec leading-[1.6] m-0">
        每個版本分開設定，沒有連結的版本不會顯示下載按鈕。請貼上檔案的分享網址，所有登入者都看得到；HouseHill 不保存檔案。
      </p>
      <div>
        <label htmlFor={`${id}-version`} className="block text-xs font-bold text-text mb-1">版本</label>
        <select id={`${id}-version`} value={version.slug} onChange={(e) => pick(e.target.value)} className={INPUT_CLS}>
          {versions.map((v) => (
            <option key={v.slug} value={v.slug}>
              {v.version}（{linksOf(v).length ? `${linksOf(v).length} 個連結` : '未設定'}）
            </option>
          ))}
        </select>
      </div>
      <datalist id={`${id}-names`}>
        {Object.values(softwareStyle).map((s) => <option key={s.label} value={s.label} />)}
      </datalist>
      {rows.map((row, i) => {
        const errors = checked && filled.includes(row) ? rowErrors(row) : {};
        const field = (key: keyof DownloadLink, label: string, placeholder: string) => {
          const inputId = `${id}-${key}-${row.id}`;
          return (
            <div className={key === 'name' ? 'flex-1 sm:flex-none sm:w-[150px] min-w-0' : 'order-1 sm:order-none w-full sm:w-auto sm:flex-1 min-w-0'}>
              <label htmlFor={inputId} className="block text-xs font-bold text-text mb-1">{label}</label>
              <input
                id={inputId} value={row[key]} placeholder={placeholder} autoComplete="off" spellCheck={false}
                {...(key === 'name' ? { list: `${id}-names` } : { type: 'url', inputMode: 'url' as const })}
                className={INPUT_CLS}
                aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `${inputId}-error` : undefined}
                onChange={(e) => change(row, { [key]: e.target.value })}
              />
              {errors[key] && <FieldError id={`${inputId}-error`}>{errors[key]}</FieldError>}
            </div>
          );
        };
        return (
          <div key={row.id} role="group" aria-label={`第 ${i + 1} 個連結`}
            className={`flex flex-wrap sm:flex-nowrap items-start gap-2 ${i ? 'border-t border-border pt-3 sm:border-0 sm:pt-0' : ''}`}>
            {field('name', '名稱', '例如 Human')}
            {field('url', '網址', 'https://')}
            <button
              type="button" aria-label={`移除第 ${i + 1} 個連結`}
              onClick={() => { setRows(rows.filter((r) => r.id !== row.id)); clearMessage(); }}
              className="mt-5 px-3 py-2 text-[13px] font-semibold rounded-[8px] border border-border bg-white text-red whitespace-nowrap"
            >
              移除
            </button>
          </div>
        );
      })}
      {filled.length === 0 && base.length > 0 && (
        <p className="text-xs text-text-sec m-0">儲存後，{version.version} 不會再顯示下載按鈕。</p>
      )}
      {rows.length < MAX_DOWNLOADS && (
        <button type="button" onClick={add} className="self-start text-[13px] font-semibold text-accent py-1">＋ 新增連結</button>
      )}
    </Dialog>
  );
}
