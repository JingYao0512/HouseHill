import type { ReactNode } from 'react';

interface BadgeProps {
  color: string;
  bg: string;
  border: string;
  children: ReactNode;
  size?: 'sm' | 'md';
}

export function Badge({ color, bg, border, children, size = 'md' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center font-semibold whitespace-nowrap rounded-md ${
        size === 'sm' ? 'text-[11px] px-2 py-[2px]' : 'text-xs px-[9px] py-[3px]'
      }`}
      style={{ color, background: bg, boxShadow: `inset 0 0 0 1px ${border}` }}
    >
      {children}
    </span>
  );
}
