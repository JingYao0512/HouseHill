import type { ConfigItem, WorkbookData } from './api';

export type Param = ConfigItem & { sheet: string; uid: string };

export function flatten(data: WorkbookData | null, sheets = Object.keys(data ?? {})): Param[] {
  if (!data) return [];
  return sheets.flatMap(sheet => data[sheet].filter(p => p.key).map(p => {
    const uid = [sheet, p.section ?? '', p.key]
      .map(part => part.replace(/%/g, '%25').replace(/›/g, '%E2%80%BA')).join(' › ');
    return { ...p, sheet, uid };
  }));
}

// 舊文章與回報可能只有名稱。同名時交由使用者選擇。
export function resolveParam(all: Param[], reference: string) {
  return all.filter(p => p.uid === reference || p.key === reference);
}
