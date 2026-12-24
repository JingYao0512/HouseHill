import { downloadBlob } from '../download';
import { useState } from 'react';
import {
  auth, fetchRequirements, fetchVersions, issueAssignees, reopenIssue, requirementTitle, updateIssue, type Issue, type IssueStatus,
} from '../api';
import { useApi } from '../hooks/useApi';
import { hrefFor } from '../hooks/useHashRoute';
import { softwareOf, statStyle } from '../tokens';

const input = 'block w-full mt-1.5 rounded-lg bg-white border border-border text-text font-normal p-2.5 text-sm';
const primary = 'bg-primary text-white rounded-lg px-3.5 py-2.5 font-semibold text-sm disabled:opacity-50';
type Props = { issue: Issue; onUpdated: (i: Issue) => void };
const labels: Record<string,string> = {
  cause: '原因', resolution: '處理方式', requirement_id: '關聯需求', severity: '嚴重程度',
  title: '標題', description: '描述', article_slug: '參考文章', related_config_key: '設定',
  software: '軟體', affected_version: '發生版本', scenario: '發生情境',
};

function Editor({issue, onUpdated, cancel}: Props & {cancel: () => void}) {
  const people = useApi(issueAssignees, []);
  const releases = useApi(fetchVersions, []);
  const requirements = useApi(signal => fetchRequirements({}, signal), []);
  const [form, setForm] = useState({
    status: issue.status, assignee: issue.assignee ?? '', cause: issue.cause ?? '',
    resolution: issue.resolution ?? '', fixed_version: issue.fixed_version ?? '',
    requirement_id: issue.requirement_id ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLTextAreaElement>) => {
      setError('');
      setForm({...form, [key]: e.target.value});
    },
  });
  const save = async () => {
    if (form.status === 'resolved' && !form.resolution.trim()) {
      setError('請填寫處理方式或結案理由');
      return;
    }
    setError('');
    setBusy(true);
    try {
      // 未變更欄位保留伺服器目前的資料，也容許舊帳號與已移除的版本。
      const patch = Object.fromEntries(Object.entries(form).filter(([key, value]) =>
        value !== (issue[key as keyof typeof form] ?? '') || (form.status === 'resolved' && key === 'resolution')));
      const updated = await updateIssue(issue.id, patch);
      cancel();
      onUpdated(updated);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <fieldset disabled={busy} className="grid sm:grid-cols-2 gap-3 mt-3 text-xs font-semibold text-text-sec">
    <label>案件負責人<select {...field('assignee')} className={input} disabled={!people.data}>
      <option value="">未指派</option>
      {[...new Set([form.assignee, ...(people.data ?? [])])].filter(Boolean).map(n => <option key={n}>{n}</option>)}
    </select></label>
    <label>案件狀態<select {...field('status')} className={input}>
      {Object.entries(statStyle).map(([key,v]) => <option key={key} value={key}>{v.label}</option>)}
    </select></label>
    <label>可驗證版本<select {...field('fixed_version')} className={input} disabled={!releases.data}>
      <option value="">尚未指定</option>
      {[...new Set([...(releases.data ?? []).map(v => v.version),form.fixed_version])].filter(Boolean)
        .map(v => <option key={v}>{v}</option>)}
    </select></label>
    <label className="min-w-0">關聯需求<select {...field('requirement_id')} className={input} disabled={!requirements.data}>
      <option value="">無關聯</option>
      {form.requirement_id && !requirements.data?.some(r => r.id === form.requirement_id) &&
        <option value={form.requirement_id}>{form.requirement_id}</option>}
      {requirements.data?.map(r => <option key={r.id} value={r.id}>
        {softwareOf(r.software)?.label ?? '未指定'} · {requirementTitle(r).slice(0,60)} · {r.id.slice(0,8)}
      </option>)}
    </select></label>
    {[people,releases,requirements].map((api,i) => api.error && <button key={i} onClick={api.reload} className="text-red">
      {['負責人','版本','需求'][i]}載入失敗，點此重試
    </button>)}
    <label className="sm:col-span-2">問題原因<textarea {...field('cause')} className={input} maxLength={2000} rows={2} /></label>
    <label className="sm:col-span-2">處理方式或結案理由<textarea {...field('resolution')} className={input} maxLength={2000} rows={3} /></label>
    {error && <p role="alert" className="sm:col-span-2 text-red">{error}</p>}
    <div className="flex gap-4 sm:col-span-2">
      <button className={primary} onClick={save}>儲存處理紀錄</button><button onClick={cancel}>取消</button>
    </div>
  </fieldset>;
}

function FollowUp({issue, onUpdated}: Props) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true);
    try { onUpdated(await reopenIssue(issue.id, reason.trim())); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <div className="mt-3">
    <label>仍未解決？請說明驗證結果
      <textarea className={input} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
    </label>
    {error && <p role="alert" className="text-red">{error}</p>}
    <button className={primary + ' mt-2'} disabled={busy || !reason.trim()} onClick={submit}>重新開啟案件</button>
  </div>;
}

function exportDraft(issue: Issue) {
  // 不帶入回報者、客戶現場描述、留言或附件。自由文字先以縮排區塊呈現。
  const block = (text?: string) => (text || '待補充').split(/\r\n?|\n/).map(line => '    ' + line).join('\n');
  const markdown = [
    '---',
    'title: ' + JSON.stringify('待審核 · ' + issue.title),
    'category: 待審核',
    'product: ' + JSON.stringify(softwareOf(issue.software || '')?.label ?? ''),
    'version: ' + JSON.stringify(issue.fixed_version || ''),
    'related_config_keys: ' + JSON.stringify(issue.related_config_key ? [issue.related_config_key] : []),
    '---', '',
    '發布前請移除可識別資訊、確認適用版本並補上驗證日期。', '',
    '## 問題原因', '', block(issue.cause), '',
    '## 處理方式', '', block(issue.resolution), '',
    '## 如何驗證', '', '待補充', '',
  ].join('\n');
  downloadBlob(new Blob([markdown], {type:'text/markdown;charset=utf-8'}), 'draft-' + issue.id + '.md');
}

export function IssueWorkflow({issue, onUpdated, canManage}: Props & {canManage?: boolean}) {
  const [editing,setEditing] = useState(false);
  const props = {issue,onUpdated};
  const link = 'text-accent font-semibold underline underline-offset-2';
  return <section className="mt-4 border border-border bg-slate-50 rounded-xl p-4 text-sm text-text-sec break-words">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h3 className="font-bold text-text">案件追蹤</h3>
      {canManage && !editing && <button className="text-accent font-bold" onClick={() => setEditing(true)}>指派與處理</button>}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 leading-6">
      <span>回報者　{issue.reporter || '無紀錄'}</span>
      <span>負責人　{issue.assignee || '未指派'}</span>
      <span>軟體　{softwareOf(issue.software || '')?.label || '未指定'}</span>
      <span>發生版本　{issue.affected_version || '未知'}</span>
    </div>
    {issue.scenario && <p className="mt-2">發生情境　{issue.scenario}</p>}
    {issue.cause && <p className="mt-3 whitespace-pre-wrap"><strong>問題原因</strong><br />{issue.cause}</p>}
    {issue.resolution && <div className="mt-3"><strong>處理方式或結案理由</strong>
      <p className="whitespace-pre-wrap">{issue.resolution}</p></div>}
    <div className="flex flex-wrap gap-3 mt-2">
      {issue.fixed_version && <a className={link} href={hrefFor('release-notes', issue.fixed_version.replace(/\./g,'-'))}>
        可驗證版本 {issue.fixed_version}</a>}
      {issue.requirement_id && <a className={link} href={hrefFor('requirements',issue.requirement_id)}>關聯需求 #{issue.requirement_id.slice(0,8)}</a>}
      {issue.article_slug && <a className={link} href={hrefFor('troubleshooting',issue.article_slug)}>參考文章 · {issue.article_slug}</a>}
    </div>
    {!!issue.history?.length && <details className="mt-3 text-xs">
      <summary className="cursor-pointer font-semibold">處理紀錄（{issue.history.length}）</summary>
      {[...issue.history].reverse().map((event,i) => <div key={i} className="mt-2 leading-5">
        {new Date(event.at).toLocaleString()} · {event.actor} · {event.fields.map(key => {
          if (key === 'status') return statStyle[event.status as IssueStatus]?.label;
          if (key === 'assignee') return event.assignee ? '指派給 ' + event.assignee : '取消指派';
          if (key === 'fixed_version') return event.fixed_version || '清除版本';
          return '更新' + (labels[key] ?? key);
        }).join('、')}
        {event.reason && <p className="whitespace-pre-wrap text-text">驗證回覆　{event.reason}</p>}
      </div>)}
    </details>}
    {canManage && !editing && issue.status === 'resolved' && issue.resolution && <div className="mt-3">
      <button className="text-accent font-semibold" onClick={() => exportDraft(issue)}>匯出知識庫草稿</button>
      <p className="mt-1 text-xs">只下載 Markdown。發布前請審核內容並移除可識別資訊。</p>
    </div>}
    {editing && canManage && <Editor {...props} cancel={() => setEditing(false)} />}
    {!editing && issue.status === 'resolved' && issue.reporter === auth.getUsername() && <FollowUp {...props} />}
  </section>;
}
