import { fetchArticles, fetchConfig, fetchConfigCategories, fetchIssues, fetchRequirements, fetchVersions, requirementTitle } from './api';
import { arrange } from './parameters';
import { regionOf, softwareOf } from './tokens';

export const scopes = {
  config: '設定指引', troubleshooting: '故障排除', issues: '異常回報',
  requirements: '需求管理', 'release-notes': '更新紀錄',
};
export type Scope = keyof typeof scopes;
type Entry = {
  id: string;
  title: string;
  detail: string;
  fields: Record<string, string | undefined>;
};
type Group = { page: Scope; entries: Entry[]; failed?: boolean };

const sources: Record<Scope, (s: AbortSignal) => Promise<Entry[]>> = {
  config: async s => {
    // 分類讀不到時仍可搜尋，只是不顯示分類
    const [book, categories] = await Promise.all([fetchConfig(s), fetchConfigCategories(s).catch(() => null)]);
    const named = Array.isArray(categories?.categories);
    return arrange(book, categories).items.map(p => ({
      id: p.uid, title: p.key, detail: named ? `${p.place} · ${p.uid}` : p.uid,
      fields: { 位置: p.uid, 分類: named ? p.place : '', 說明: p.description, 選項: p.options, 預設值: p.default },
    }));
  },
  troubleshooting: async s => (await fetchArticles({index: true}, s)).map(a => ({
    id: a.slug, title: a.title, detail: a.category || a.slug,
    fields: { 標籤: a.tags.join(' '), 設定: a.related_config_keys.join(' '), 文章: a.search_text || a.snippet, 檔名: a.slug },
  })),
  issues: async s => (await fetchIssues({}, s)).map(i => ({
    id: i.id, title: i.title, detail: '#' + i.id.slice(0, 8),
    fields: { 回報者: i.reporter, 負責人: i.assignee, 處理方式: i.resolution, 原因: i.cause,
      發生情境: i.scenario, 發生版本: i.affected_version, 可驗證版本: i.fixed_version, 軟體: softwareOf(i.software || '')?.label,
      編號: i.id, 參數: i.related_config_key, 描述: i.description, 留言: i.comments?.map(c => c.text).join(" ") },
  })),
  requirements: async s => (await fetchRequirements({}, s)).map(r => ({
    id: r.id, title: requirementTitle(r), detail: softwareOf(r.software)?.label || '未指定產品',
    fields: { 內容: r.content, 編號: r.id, 開發編號: r.dev_id, 軟體版本: r.software_version, 發布版本: r.target_version, 需求來源: r.requester, 負責人: r.assignee, 產品: softwareOf(r.software)?.label, 區域: regionOf(r.region) },
  })),
  'release-notes': async s => (await fetchVersions(s)).map(v => ({
    id: v.slug, title: v.version, detail: v.date,
    fields: { 更新內容: Object.values(v.notes ?? {}).flat().join(' '), 摘要: v.summary, 日期: v.date },
  })),
};

export async function loadIndex(signal: AbortSignal): Promise<Group[]> {
  return Promise.all((Object.keys(sources) as Scope[]).map(async page => {
    try { return {page, entries: await sources[page](signal)}; }
    catch { return {page, entries: [], failed: true}; }
  }));
}

const aliases = [
  ['連線逾時', '連線超時', '逾時', 'timeout'], ['連線被拒', 'association rejected'],
  ['加密鎖', 'dongle'], ['連接埠', 'port'], ['資料庫', 'database'],
];

export function relatedTerms(text: string) {
  const q = text.trim().toLowerCase();
  return [q, ...(aliases.find(a => a.includes(q)) ?? []).filter(t => t !== q)];
}

export function expandSymptoms(text: string) {
  const q = text.toLowerCase();
  return [q, ...aliases.filter(group => group.some(term => q.includes(term))).flat()].join(' ');
}

export function findResults(groups: Group[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = relatedTerms(q);
  return groups.map(({page, entries}) => {
    const hits = entries.flatMap(entry => {
      const fields = Object.entries({ 名稱: entry.title, ...entry.fields });
      for (const term of terms) {
        const field = fields.find(([, v]) => v?.toLowerCase().includes(term));
        if (!field) continue;
        const [label, value] = field;
        const exact = entry.title.toLowerCase() === term || entry.id.toLowerCase() === term;
        const rank = exact ? (term === q ? 0 : 1) : label === '名稱' ? 2 : 3;
        const start = Math.max(0, value!.toLowerCase().indexOf(term) - 28);
        const excerpt = label === '名稱' || entry.detail.includes(value!) ? '' :
          (start ? '…' : '') + value!.slice(start, start + 96);
        return [{ ...entry, term, label, excerpt, rank }];
      }
      return [];
    }).sort((a, b) => a.rank - b.rank);
    return {page, hits};
  }).filter(g => g.hits.length).sort((a, b) => a.hits[0].rank - b.hits[0].rank);
}
