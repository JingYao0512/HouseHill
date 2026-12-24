// Design tokens — single source of truth shared with Tailwind config.
// Use these constants where Tailwind classes can't easily express the value
// (gradients, dynamic per-severity colors, inline svg fills, etc.).

export const T = {
  bg: '#f5f7fb',
  surface: '#ffffff',
  border: '#dfe5ee',
  borderLight: '#e9edf4',
  text: '#112443',
  textSec: '#475569',
  textMuted: '#52647a',
  primary: '#112443',
  accent: '#245ed8',
  accentBg: '#eff6ff',
  accentBorder: '#bfdbfe',
  accentStrong: '#1d50b8',
  green: '#087653',
  greenBg: '#f0fdf4',
  greenBorder: '#bbf7d0',
  red: '#c83045',
  redBg: '#fef2f2',
  redBorder: '#fecaca',
  amber: '#9a5309',
  amberBg: '#fffbeb',
  amberBorder: '#fde68a',
  purple: '#6b40c4',
  purpleBg: '#f5f3ff',
  purpleBorder: '#ddd6fe',
  // 陰影與圓角（對齊 design handoff 的 T）
  shadow: '0 2px 5px rgba(25,52,91,0.035)',
  shadowMd: '0 8px 24px rgba(25,52,91,0.09)',
  shadowBtn: '0 3px 8px rgba(23,57,112,0.15)',
  radius: 12,
  radiusSm: 8,
} as const;

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type IssueStatus = 'open' | 'in-progress' | 'resolved';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type ReleaseType = 'patch' | 'minor' | 'major';

// 帳號權限角色分級
export type Role = 'user' | 'manager' | 'admin';

// 需求管理 (Requirements) —— 與帳號申請的 RequestStatus 語意不同，另立一組。
// 進度 5 種；內部代碼沿用舊值（舊的 evaluating 已由遷移腳本轉為 pending）。
export type ReqStatus = 'pending' | 'in-progress' | 'done' | 'on-hold' | 'rejected';
// 軟體（單選；匯入時由 Excel 分頁名稱決定，舊資料可能為空字串＝未指定）
export type Software = 'human' | 'vet' | 'hcr' | 'viewer';
// 區域（單選；匯入與舊資料為空字串＝未指定）
export type Region = 'taiwan' | 'asia' | 'east-asia' | 'india' | 'europe' | 'americas' | 'middle-east';
export type Priority = 'high' | 'medium' | 'low';

export interface ColorTriad {
  color: string;
  bg: string;
  border: string;
  label: string;
}

export const sevStyle: Record<Severity, ColorTriad & { desc: string }> = {
  critical: { color: T.red, bg: T.redBg, border: T.redBorder, label: '緊急', desc: '系統無法運作，影響所有使用者' },
  high: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: '高', desc: '核心功能異常，部分使用者受影響' },
  medium: { color: T.accent, bg: T.accentBg, border: T.accentBorder, label: '中', desc: '功能受損但有替代方案' },
  low: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: '低', desc: '輕微問題，不影響主要功能' },
};

export const statStyle: Record<IssueStatus, ColorTriad> = {
  open: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: '待處理' },
  'in-progress': { color: T.purple, bg: T.purpleBg, border: T.purpleBorder, label: '處理中' },
  resolved: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: '已解決' },
};

export const reqStatusStyle: Record<RequestStatus, ColorTriad> = {
  pending: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: '待審核' },
  approved: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: '已核准' },
  rejected: { color: T.red, bg: T.redBg, border: T.redBorder, label: '已拒絕' },
};

export const rnTypeStyle: Record<ReleaseType, ColorTriad> = {
  patch: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: 'patch' },
  minor: { color: T.accent, bg: T.accentBg, border: T.accentBorder, label: 'minor' },
  major: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: 'major' },
};

// 需求進度（5 種）
export const reqmtStatusStyle: Record<ReqStatus, ColorTriad> = {
  pending: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: '未評估' },
  'in-progress': { color: T.purple, bg: T.purpleBg, border: T.purpleBorder, label: '進行中' },
  done: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: '已完成' },
  'on-hold': { color: T.textSec, bg: T.bg, border: T.border, label: '停止' },
  rejected: { color: T.red, bg: T.redBg, border: T.redBorder, label: '無法執行' },
};

// 資料庫裡若殘留未知進度（例如尚未遷移的 evaluating），以灰色原值顯示而不是讓畫面壞掉。
export const reqmtStatusOf = (s: string): ColorTriad =>
  reqmtStatusStyle[s as ReqStatus] ?? {
    color: T.textSec,
    bg: T.bg,
    border: T.border,
    label: s === 'evaluating' ? '評估中（舊）' : s || '—',
  };

// 軟體
export const softwareStyle: Record<Software, ColorTriad> = {
  human: { color: T.accentStrong, bg: T.accentBg, border: T.accentBorder, label: 'Human' },
  vet: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: 'Vet' },
  hcr: { color: T.purple, bg: T.purpleBg, border: T.purpleBorder, label: 'HCR' },
  viewer: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: 'Viewer' },
};

export const softwareOf = (s: string): ColorTriad | null =>
  softwareStyle[s as Software] ?? null;

// 區域：只有名稱，標籤一律用中性色，避免和急迫性、進度的顏色混淆
export const regionLabel: Record<Region, string> = {
  taiwan: '臺灣',
  asia: '亞洲區',
  'east-asia': '東亞區',
  india: '印度',
  europe: '歐洲',
  americas: '美洲',
  'middle-east': '中東',
};

export const regionOf = (s?: string): string => regionLabel[s as Region] ?? '';

// 優先順序（高中低，交通號誌配色）
export const priStyle: Record<Priority, ColorTriad> = {
  high: { color: T.red, bg: T.redBg, border: T.redBorder, label: '高' },
  medium: { color: T.amber, bg: T.amberBg, border: T.amberBorder, label: '中' },
  low: { color: T.green, bg: T.greenBg, border: T.greenBorder, label: '低' },
};

// 帳號角色（三層）
export const roleStyle: Record<Role, ColorTriad> = {
  admin: { color: T.red, bg: T.redBg, border: T.redBorder, label: '管理員' },
  manager: { color: T.accentStrong, bg: T.accentBg, border: T.accentBorder, label: '開發者' },
  user: { color: T.textSec, bg: T.bg, border: T.border, label: '使用者' },
};
