import { fetchRequirementIssues, type IssueLink } from '../api';
import { useApi } from '../hooks/useApi';
import { hrefFor } from '../hooks/useHashRoute';
import { statStyle } from '../tokens';

export function IssueLinks({ items }: { items?: IssueLink[] }) {
  if (!items?.length) return null;
  return <div className="mt-3 py-2 border-t border-border text-xs text-text-sec">
    <div className="font-semibold mb-2">關聯案件 · {items.length}</div>
    {items.map(i => <a key={i.id} href={hrefFor('issues', i.id)}
      className="block py-1 text-accent break-words hover:underline">
      #{i.id.slice(0,8)} · {i.title} · {statStyle[i.status]?.label}
    </a>)}
  </div>;
}

export function RequirementIssues({ id }: { id: string }) {
  const { data, error, reload } = useApi(signal => fetchRequirementIssues(id,signal), [id]);
  if (error) return <button className="mt-2 text-red text-xs" onClick={reload}>關聯案件載入失敗，重試</button>;
  return <IssueLinks items={data ?? []} />;
}
