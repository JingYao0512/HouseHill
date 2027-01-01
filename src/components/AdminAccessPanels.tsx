import { useState } from 'react';
import { fetchAiAccess, fetchLogins, setAiAccess, type AiAccess, type AiAccessChange, type LoginEvent } from '../api';
import { useApi } from '../hooks/useApi';
import { T, roleStyle } from '../tokens';
import { Card, Notice, PanelHeader, SecondaryButton, errMsg, formatTime } from './AdminUploadParts';
import { EmptyState, ErrorState, LoadingState } from './States';

const TH = 'px-1 sm:px-3 py-2 text-left text-[11px] font-bold text-text-muted whitespace-nowrap';
const TD = 'px-1 sm:px-3 py-2.5 text-xs sm:text-[13px] text-text';

const LOGIN_VIEWS = [[false, '成功登入'], [true, '失敗與擋下']] as const;

/** 後台：誰、何時、從哪個 IP 登入，以及失敗的嘗試 */
export function LoginLogPanel() {
  const [failedView, setFailedView] = useState(false);
  return (
    <div className="max-w-[760px]">
      <PanelHeader
        title="登入紀錄"
        subtitle={failedView
          ? '帳號或密碼錯誤，以及因次數過多被擋下的嘗試，保留 90 天。短時間內出現很多筆，或同一個 IP 嘗試多個帳號，可能是有人在猜密碼。'
          : '每次登入成功都會記下帳號、時間與來源 IP，保留 90 天後自動刪除。登入後最多 24 小時需重新登入，因此持續使用的人每天都會出現。'}
      />
      <div role="group" aria-label="紀錄類型" className="inline-flex rounded-lg bg-slate-100 border border-border p-1 mb-3">
        {LOGIN_VIEWS.map(([value, label]) => (
          <button key={label} type="button" aria-pressed={failedView === value} onClick={() => setFailedView(value)}
            className="rounded border-0 bg-transparent px-3 py-1 text-xs font-semibold text-text-sec cursor-pointer aria-pressed:bg-white aria-pressed:text-accent aria-pressed:shadow">
            {label}
          </button>
        ))}
      </div>
      <LoginEvents key={String(failedView)} failedView={failedView} />
    </div>
  );
}

function LoginEvents({ failedView }: { failedView: boolean }) {
  const { data, loading, error, reload } = useApi((signal) => fetchLogins(failedView, '', signal), []);
  const [older, setOlder] = useState<{ items: LoginEvent[]; more: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [query, setQuery] = useState('');

  const all = [...(data?.items ?? []), ...(older?.items ?? [])];
  const more = older ? older.more : data?.more;
  const q = query.trim().toLowerCase();
  const nameOf = (e: LoginEvent) => e.username || '不存在的帳號';
  const rows = q ? all.filter((e) => nameOf(e).toLowerCase().includes(q) || e.ip.includes(q)) : all;

  const loadOlder = async () => {
    setBusy(true);
    setFailed('');
    try {
      const page = await fetchLogins(failedView, all[all.length - 1].at);
      setOlder({ items: [...(older?.items ?? []), ...page.items], more: page.more });
    } catch (e) {
      setFailed(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex gap-2 mb-3">
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          aria-label="篩選帳號或 IP" placeholder="篩選帳號或 IP"
          className="flex-1 min-w-0 px-3 py-2 rounded-[8px] text-[13px] bg-white border border-border"
        />
        <SecondaryButton disabled={loading} onClick={() => { setOlder(null); setFailed(''); reload(); }}>重新整理</SecondaryButton>
      </div>
      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <Card>
          {rows.length === 0 ? (
            <EmptyState title={q ? '已載入的紀錄中沒有符合的項目' : failedView ? '沒有失敗的登入' : '還沒有登入紀錄'}
              hint={q && more ? '可以載入更早的紀錄再找。' : undefined} />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>{['時間', '帳號', 'IP', ...(failedView ? ['結果'] : [])].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((e, i) => (
                  <tr key={`${e.at}-${i}`} style={{ borderTop: `1px solid ${T.borderLight}` }}>
                    <td className={`${TD} min-w-[5rem] sm:whitespace-nowrap tabular-nums`}>{formatTime(e.at)}</td>
                    <td className={e.username ? `${TD} min-w-[3.75rem] font-mono font-semibold break-all` : `${TD} min-w-[3.75rem] italic`}>{nameOf(e)}</td>
                    <td className={`${TD} font-mono break-all min-w-[6.25rem]`}>{e.ip || '無法判斷'}</td>
                    {failedView && (
                      <td className={`${TD} font-semibold`} style={{ color: e.blocked ? T.red : T.amber }}>
                        {e.blocked ? '已擋下' : '帳密錯誤'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {failed && <Notice tone="error">無法載入更早的紀錄：{failed}</Notice>}
          {more && (
            <div className="mt-3 text-center">
              <SecondaryButton disabled={busy} onClick={loadOlder}>{busy ? '載入中…' : '載入更早的紀錄'}</SecondaryButton>
            </div>
          )}
          {failedView && (
            <p className="text-xs text-text-muted m-0 mt-3">
              同一個 IP 被擋下時，10 分鐘內只記第一次。遭到大量攻擊時每小時最多記錄 200 筆，完整內容請查 Google Cloud 的日誌。
            </p>
          )}
        </Card>
      )}
    </>
  );
}

/** 每天次數的輸入欄：按 Enter 或離開欄位時儲存；沒有存成功就還原 */
function DailyLimit({ label, value, onSave }: {
  label: string;
  value: number;
  /** 收到 0 代表輸入的不是數字；回傳是否已儲存 */
  onSave: (limit: number) => Promise<boolean>;
}) {
  const [text, setText] = useState(String(value));
  const commit = async () => {
    const limit = /^[0-9]+$/.test(text.trim()) ? Number(text) : 0;
    const saved = limit === value || (await onSave(limit));
    // 儲存期間又改了內容就不覆蓋
    setText((now) => (now === text ? String(saved ? limit : value) : now));
  };
  return (
    <input
      type="text" inputMode="numeric" maxLength={2} value={text} aria-label={label}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      className="w-9 sm:w-11 px-1 py-1 rounded-[6px] text-center tabular-nums bg-white border border-border"
    />
  );
}

/** 後台：決定哪些帳號能使用 AI 智慧建立、每天幾次，並查看今天的用量 */
export function AiAccessPanel() {
  const { data, loading, error, reload } = useApi<AiAccess>(fetchAiAccess, []);
  const [changed, setChanged] = useState<Record<string, AiAccessChange>>({});
  const [saving, setSaving] = useState('');
  const [failed, setFailed] = useState('');
  const [saved, setSaved] = useState('');

  /** 儲存成功才更新畫面；回傳是否成功 */
  const save = async (username: string, change: AiAccessChange, label: string) => {
    setFailed('');
    setSaved('');
    try {
      await setAiAccess(username, change);
      setChanged((all) => ({ ...all, [username]: { ...all[username], ...change } }));
      return true;
    } catch (e) {
      setFailed(`「${username}」的${label}沒有變更：${errMsg(e)}`);
      return false;
    }
  };

  const toggle = async (username: string, allowed: boolean) => {
    if (saving) return;
    setSaving(username);
    await save(username, { allowed }, '權限');
    setSaving('');
  };

  const max = data?.max_daily_limit ?? 0;
  const saveLimit = async (username: string, limit: number) => {
    if (limit < 1 || limit > max) {
      setSaved('');
      setFailed(`「${username}」的每天次數沒有變更：請輸入 1～${max} 的整數。`);
      return false;
    }
    const ok = await save(username, { daily_limit: limit }, '每天次數');
    if (ok) setSaved(`已儲存：「${username}」每天最多 ${limit} 次。`);
    return ok;
  };

  const limits = data?.limits;
  return (
    <div className="max-w-[760px]">
      <PanelHeader
        title="AI 權限"
        subtitle="只有開啟的帳號能使用 AI，管理員也需要自己開啟。所有人可用來提出需求；開發者和管理員還能用來寫故障排除文章，兩者共用每天的次數。變更立即生效。"
      />
      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && data && (
        <Card>
          <p className="text-[13px] text-text m-0">
            今天全站已使用 <strong>{data.site_used}</strong>{limits && ` ／ ${limits.site}`} 次。
          </p>
          <p className="text-xs text-text-muted m-0 mt-1 leading-[1.6]">
            每個帳號每天的次數可設 1～{max}{limits && `，預設 ${limits.user}`}，改好後按 Enter 或點其他地方就會儲存。補充回答與重新產生也各算一次。
          </p>
          {!data.available && (
            <Notice tone="warn">AI 目前未啟用（尚未完成設定，或已緊急停用）。權限會先保存，啟用後才會生效。</Notice>
          )}
          {/* 固定高度：訊息出現或消失時表格不會移動，才不會點錯開關 */}
          <div className="mt-2 min-h-[2.5rem] text-xs leading-5 font-semibold">
            {failed && <p role="alert" className="m-0" style={{ color: T.red }}>{failed}</p>}
            <p role="status" className="m-0" style={{ color: T.green }}>{saved}</p>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr>{['帳號', '角色', '今天使用／上限', 'AI 權限'].map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {data.users.map((u) => {
                const { allowed, daily_limit } = { ...u, ...changed[u.username] };
                return (
                  <tr key={u.username} style={{ borderTop: `1px solid ${T.borderLight}` }}>
                    <td className={`${TD} font-mono font-semibold break-all`}>{u.username}</td>
                    <td className={`${TD} whitespace-nowrap`}>{roleStyle[u.role].label}</td>
                    <td className={`${TD} whitespace-nowrap tabular-nums`}>
                      {u.used} ／{' '}
                      <DailyLimit label={`${u.username} 每天最多使用次數`} value={daily_limit}
                        onSave={(limit) => saveLimit(u.username, limit)} />
                      {' '}次
                    </td>
                    <td className={TD}>
                      <label className="inline-flex items-center gap-2 whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox" role="switch" checked={allowed} aria-label={`${u.username} 的 AI 權限`}
                          aria-busy={saving === u.username} onChange={(e) => toggle(u.username, e.target.checked)}
                          className="w-4 h-4"
                        />
                        <span aria-hidden style={{ color: allowed ? T.green : T.textMuted }}>{allowed ? '可使用' : '關閉'}</span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
