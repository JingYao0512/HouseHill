import { useState, type FormEvent } from 'react';
import { changeRequirementAssignees, fetchRequirementAssignees } from '../api';
import { useApi } from '../hooks/useApi';
import { T } from '../tokens';
import { Card, PanelHeader, PrimaryButton, SecondaryButton, errMsg } from './AdminUploadParts';
import { EmptyState, ErrorState, LoadingState } from './States';

const TH = 'px-1 sm:px-3 py-2 text-left text-[11px] font-bold text-text-muted whitespace-nowrap';
const TD = 'px-1 sm:px-3 py-2 text-[13px] text-text';

/** 後台：需求「負責人」選單的名單 */
export default function RequirementAssigneesPanel() {
  const { data, loading, error, reload } = useApi<string[]>(fetchRequirementAssignees, []);
  const [changed, setChanged] = useState<string[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [saved, setSaved] = useState('');
  const names = changed ?? data ?? [];

  const change = async (body: { add: string } | { remove: string }, done: string) => {
    if (busy) return false;
    setBusy(true);
    setFailed('');
    setSaved('');
    try {
      setChanged(await changeRequirementAssignees(body));
      setSaved(done);
      return true;
    } catch (e) {
      setFailed(`名單沒有變更：${errMsg(e)}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) {
      setSaved('');
      setFailed('請輸入負責人姓名。');
      return;
    }
    if (await change({ add: value }, `已加入「${value}」。`)) setName('');
  };

  return (
    <div className="max-w-[760px]">
      <PanelHeader
        title="負責人名單"
        subtitle="需求的「負責人」只能從這份名單選擇，變更立即生效。移除後，已指派給這個人的需求不會改變。"
      />
      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <Card>
          <form onSubmit={add} className="flex gap-2">
            <input
              value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
              aria-label="新負責人姓名" placeholder="輸入姓名"
              className="flex-1 min-w-0 px-3 py-2 rounded-[8px] text-[13px] bg-white border border-border"
            />
            <PrimaryButton disabled={busy}>加入</PrimaryButton>
          </form>
          <p className="text-xs text-text-muted m-0 mt-2 leading-[1.6]">
            姓名和對方的暱稱或帳號相同時，對方才能在需求管理用「指派給我」找到自己負責的需求。
          </p>
          {/* 固定高度：訊息出現或消失時表格不會移動，才不會點錯人 */}
          <div className="mt-2 min-h-[1.25rem] text-xs leading-5 font-semibold break-words">
            {failed && <p role="alert" className="m-0" style={{ color: T.red }}>{failed}</p>}
            <p role="status" className="m-0" style={{ color: T.green }}>{saved}</p>
          </div>
          {names.length === 0 ? (
            <EmptyState title="名單還沒有人" hint="在上方輸入姓名後按「加入」。" />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={TH}>負責人（{names.length} 人）</th>
                  <th scope="col" className={TH}><span className="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                {names.map((n) => (
                  <tr key={n} style={{ borderTop: `1px solid ${T.borderLight}` }}>
                    <td className={`${TD} font-semibold break-words`}>{n}</td>
                    <td className={`${TD} text-right whitespace-nowrap`}>
                      <SecondaryButton disabled={busy} label={`移除 ${n}`}
                        onClick={() => change({ remove: n }, `已移除「${n}」。`)}>
                        移除
                      </SecondaryButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
