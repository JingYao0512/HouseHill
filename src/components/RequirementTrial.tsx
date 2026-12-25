import { useState } from 'react';
import {
  fetchRequirementTrial, fetchRequirementTrialStats, setRequirementFollowUp,
  type RequirementTrialGroup,
} from '../api';
import { useApi } from '../hooks/useApi';
import Dialog, { DialogButton } from './Dialog';
import { LoadingState } from './States';

const CHOICES = [[null, '尚未標記'], [true, '需要回問'], [false, '不需回問']] as const;

/** 開發者標記這筆需求是否需要回問提出者；匯入與舊需求沒有提單紀錄，不顯示 */
export function RequirementFollowUp({ id }: { id: string }) {
  const { data, error: loadError, reload } = useApi((signal) => fetchRequirementTrial(id, signal), [id]);
  const [marked, setMarked] = useState<boolean | null>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (loadError) {
    return (
      <button type="button" onClick={reload} className="mb-4 text-xs text-red bg-transparent border-0 p-0">
        回問紀錄載入失敗，重試
      </button>
    );
  }
  if (!data?.trial) return null;
  const value = marked === undefined ? data.trial.follow_up : marked;

  const save = async (next: boolean | null) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    setMarked(next);
    try {
      await setRequirementFollowUp(id, next);
    } catch {
      setMarked(value);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-4 text-xs">
      <label className="flex flex-wrap items-center gap-2 text-text-sec">
        是否需要回問提出者才能評估
        <select value={String(value)} aria-busy={saving}
          onChange={(e) => save(CHOICES.find(([choice]) => String(choice) === e.target.value)![0])}
          className="bg-white border border-border rounded-lg p-1.5 text-xs text-text">
          {CHOICES.map(([choice, label]) => <option key={label} value={String(choice)}>{label}</option>)}
        </select>
      </label>
      {failed && <p role="alert" className="text-red font-semibold m-0 mt-1">無法儲存標記，請再試一次。</p>}
    </div>
  );
}

const ENTRY_LABEL = { ai: 'AI 智慧建立', manual: '手動填寫' } as const;

function duration(seconds: number): string {
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole} 秒` : `${Math.floor(whole / 60)} 分 ${whole % 60} 秒`;
}

function medianText({ median_seconds: value }: RequirementTrialGroup, target: number): string {
  if (value === null) return '—';
  return `${duration(value)}（${value < target ? '達標' : '未達標'}）`;
}

/** 提單成效：AI 與手動兩種方式的時間與回問比例 */
export function RequirementTrialDialog({ onClose }: { onClose: () => void }) {
  const { data, loading, error, reload } = useApi(fetchRequirementTrialStats, []);
  const entries = Object.keys(ENTRY_LABEL) as (keyof typeof ENTRY_LABEL)[];
  const rows: [string, (group: RequirementTrialGroup) => string][] = data ? [
    ['提單筆數', (g) => `${g.count} 筆`],
    ['提單時間中位數', (g) => medianText(g, data.target_seconds)],
    ['需要回問', (g) => (g.reviewed
      ? `${g.follow_up}／${g.reviewed} 筆（${Math.round((g.follow_up / g.reviewed) * 100)}%）`
      : '尚未標記')],
  ] : [];
  return (
    <Dialog title="提單成效" onClose={onClose} footer={<DialogButton onClick={onClose}>關閉</DialogButton>}>
      {loading && <LoadingState />}
      {error && (
        <p role="alert" className="text-xs text-red font-semibold m-0">
          暫時無法讀取提單成效。{' '}
          <button type="button" onClick={reload} className="text-accent underline bg-transparent border-0 p-0 font-semibold">重試</button>
        </p>
      )}
      {data && !loading && !error && (
        <>
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="text-left text-text-sec">
                <td className="py-2" />
                {entries.map((entry) => <th key={entry} scope="col" className="py-2 px-2 font-semibold">{ENTRY_LABEL[entry]}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, show]) => (
                <tr key={label} className="border-t border-border">
                  <th scope="row" className="py-2 pr-2 text-left font-semibold text-text-sec">{label}</th>
                  {entries.map((entry) => <td key={entry} className="py-2 px-2">{show(data[entry])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-text-sec m-0">
            目標：中位數低於 {data.target_seconds} 秒。時間從開啟視窗算到送出成功的那一次；回問比例只計入已標記的需求。
            統計最近 {data.limit} 筆由畫面提出的需求，筆數少時僅供參考。
          </p>
        </>
      )}
    </Dialog>
  );
}
