import type { ConfigCategories, ConfigItem, WorkbookData } from './api';

export type Param = ConfigItem & { sheet: string; uid: string };

export function flatten(data: WorkbookData | null, sheets = Object.keys(data ?? {})): Param[] {
  if (!data) return [];
  return sheets.flatMap(sheet => data[sheet].filter(p => p.key).map(p => {
    const uid = [sheet, p.section ?? '', p.key]
      .map(part => part.replace(/%/g, '%25').replace(/›/g, '%E2%80%BA')).join(' › ');
    return { ...p, sheet, uid };
  }));
}

/** 尚未分類、已廢除的代碼；與後端 config_categories.py 相同。 */
export const UNSORTED = 'unsorted';
export const RETIRED = 'retired';

export type PlacedParam = Param & { category: string; sub: string; path: string; place: string };
export interface CategoryTile {
  id: string;
  name: string;
  note: string;
  count: number;
  subs: { id: string; name: string; count: number }[];
}

/**
 * 把設定項目放進兩層分類。每個項目一定會出現一次：分類讀不到、或項目沒有歸屬時放進「尚未分類」。
 * tiles 只包含有項目的方塊。
 */
export function arrange(data: WorkbookData | null, source: ConfigCategories | null) {
  const categories = Array.isArray(source?.categories) ? source.categories : [];
  const names = new Map(categories.flatMap(c => [
    [c.id, c.name] as const,
    ...c.subs.map(s => [c.id + '.' + s.id, `${c.name} › ${s.name}`] as const),
  ]));
  const placements = new Map((source?.placements ?? []).map((p, index) => [p.uid, { ...p, index }]));
  const items = flatten(data).map((p): PlacedParam & { index: number } => {
    const at = placements.get(p.uid);
    const place = at?.sub && names.get(at.category + '.' + at.sub);
    return place
      ? { ...p, category: at.category, sub: at.sub, path: at.path, place, index: at.index }
      : { ...p, category: UNSORTED, sub: '', path: at?.path ?? '', place: '尚未分類', index: Infinity };
  }).sort((a, b) => a.index === b.index ? 0 : a.index - b.index);

  const count = (category: string, sub?: string) =>
    items.filter(p => p.category === category && (sub === undefined || p.sub === sub)).length;
  const known = categories.some(c => c.id === UNSORTED) ? categories
    : [...categories, { id: UNSORTED, name: '尚未分類', note: '', subs: [] }];
  const tiles: CategoryTile[] = known.map(c => ({
    ...c, count: count(c.id),
    subs: c.subs.map(s => ({ ...s, count: count(c.id, s.id) })).filter(s => s.count),
  })).filter(c => c.count);
  return { items: items as PlacedParam[], tiles };
}

/** 網址裡的位置：#/config/fpd、#/config/fpd.exposure，或單一設定項目的完整位置（一定含有「 › 」）。 */
export const categoryId = (category: string, sub = '') => category + (sub && '.' + sub);

export function parseTarget(id: string | null) {
  if (!id) return { category: '', sub: '', uid: '' };
  if (id.includes(' › ')) return { category: '', sub: '', uid: id };
  const dot = id.indexOf('.');
  return dot < 0 ? { category: id, sub: '', uid: '' } : { category: id.slice(0, dot), sub: id.slice(dot + 1), uid: '' };
}

// 舊文章與回報可能只有名稱。同名時交由使用者選擇。
export function resolveParam(all: Param[], reference: string) {
  return all.filter(p => p.uid === reference || p.key === reference);
}
