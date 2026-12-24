import { fetchConfig } from '../api';
import { useApi } from '../hooks/useApi';
import { navigate } from '../hooks/useHashRoute';
import { flatten, resolveParam } from '../parameters';

export function ConfigReferences({ names }: { names: string[] }) {
  const { data, loading, error, reload } = useApi(fetchConfig, []);
  if (loading) return <span className="text-xs">正在核對設定…</span>;
  if (error) return <button className="text-xs text-accent" onClick={reload}>
    {names.join('、')} · 無法核對設定，重試
  </button>;
  const all = flatten(data);
  return <>{names.map(name => {
    const matches = resolveParam(all, name);
    return <div key={name} className="flex flex-wrap items-center gap-1 text-xs break-all">
      {!matches.length && <span className="text-amber-800">{name} · 目前版本查無此設定</span>}
      {matches.length > 1 && <span>有 {matches.length} 個同名設定，請選擇位置</span>}
      {matches.map(p => <button key={p.uid} className="rounded bg-blue-50 px-2 py-1 text-accent text-left"
        onClick={() => navigate('config', p.uid)}>{p.uid} →</button>)}
    </div>;
  })}</>;
}
