import { SHOW_ASSISTANT } from '../hooks/useHashRoute';
import type { PageId } from '../types';

const allSections = [
  { id: 'config', label: '設定指引', short: '設定' },
  { id: 'issues', label: '異常回報', short: '回報' },
  { id: 'requirements', label: '需求管理', short: '需求' },
  { id: 'troubleshooting', label: '故障排除', short: '排除' },
  { id: 'release-notes', label: '更新紀錄', short: '更新' },
  { id: 'assistant', label: '客服小幫手', short: '客服' },
] as const satisfies readonly { id: PageId; label: string; short: string }[];

export const sections = allSections.filter(({ id }) => SHOW_ASSISTANT || id !== 'assistant');

export function Brand({className = ''}: {className?: string}) {
  return <div className={'flex items-center gap-2 shrink-0 text-primary ' + className}>
    <svg viewBox="0 0 40 36" width="1.95em" height="1.8em" aria-hidden="true">
      <path fill="#2563eb" d="M1 31 15 5q1.4-2.6 2.9 0l5 9.5-4.2 7.8-2.5-4.9L9 31Z"/>
      <path fill="#153567" d="M13 31 25 9.5q1.5-2.6 3 0L39 31h-8l-4.8-9.1L21 31Z"/>
    </svg>
    <span className="font-extrabold tracking-[-.045em]">HouseHill</span>
  </div>;
}

const paths = {
  config: 'M3 6h5m0 0h13M3 12h18M3 18h18M8 4v4m9 2v4M11 16v4',
  issues: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7v6m0 4v-.35',
  requirements: 'M9 5H6a2 2 0 0 0-2 2v13q0 2 2 2h12q2 0 2-2V7q0-2-2-2h-3M9 3h6v4H9zm0 11 2 2 4-5',
  troubleshooting: 'M21 7a6 6 0 0 1-7.6 7.4l-7 7a2.6 2.6 0 0 1-3.7-3.7l7-7A6 6 0 0 1 17 3l-4 4 4 4Z',
  'release-notes': 'M3 7 12 2l9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  assistant: 'M21 12a9 9 0 0 1-12 8.5L3 22l1.5-5A9 9 0 1 1 21 12ZM8 12h.1m3.9 0h.1m3.9 0h.1',
  admin: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5Zm-3 10 2 2 4-5',
  all: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  System: 'M3 4h18v13H3zm9 13v4m-5 0h10',
  Protocol: 'M9 3h6v5H9zm-6 13h6v5H3zm12 0h6v5h-6zm-3-8v4m-6 4v-4h12v4',
  Image: 'M3 3h18v18H3zM3 17l5-5 4 4 5-7 4 5M9 8a1 1 0 1 0-2 0 1 1 0 1 0 2 0',
  Generator: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  restart: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  folder: 'M3 5h7l2 3h9v11H3Z',
};

export function SymbolIcon({name, size=18}: {name: string; size?: number}) {
  const path = Object.prototype.hasOwnProperty.call(paths, name) ? paths[name as keyof typeof paths] : paths.folder;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="shrink-0" aria-hidden="true"
    stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}
