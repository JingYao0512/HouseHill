import { Brand, sections, SymbolIcon } from './Brand';
import { openSearch } from './GlobalSearch';
import { useState, useRef, useEffect } from 'react';
import type { PageId } from '../types';
import { SearchIcon } from './icons';
import { auth } from '../api';
import { useNickname } from '../hooks/useNickname';
import { roleStyle } from '../tokens';
import NicknameDialog from './NicknameDialog';

interface NavHeaderProps {
  active: PageId;
  onNav: (id: PageId) => void;
  search?: { value: string; onChange: (q: string) => void; placeholder: string };
  onLogout?: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
  mobile?: boolean;
}

function AvatarMenu({
  isAdmin,
  onAdminClick,
  onLogout,
  mobile,
}: {
  isAdmin?: boolean;
  onAdminClick?: () => void;
  onLogout?: () => void;
  mobile?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLButtonElement>(null);
  const username = auth.getUsername() ?? 'user';
  const nickname = useNickname();
  const roleLabel = roleStyle[auth.getRole()].label;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={avatar}
        onClick={() => setOpen((v) => !v)}
        aria-label="帳號選單"
        aria-expanded={open}
        className={`rounded-full bg-[#dfebff] text-accent-strong font-bold text-sm grid place-items-center ${mobile ? 'size-9' : 'size-[34px]'}`}
      >
        {[...(nickname || username)][0].toUpperCase()}
      </button>
      {open && (
        <div
          className="absolute right-0 top-full mt-1.5 bg-white rounded-[8px] z-50 min-w-[160px] overflow-hidden"
          style={{
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
          }}
        >
          <div
            className="px-3.5 py-2.5"
            style={{ borderBottom: '1px solid #f1f5f9' }}
          >
            <div className="text-[13px] font-semibold text-text break-words">{nickname || username}</div>
            {nickname && <div className="text-[11px] text-text-sec break-all">帳號 {username}</div>}
            <div className="text-[11px] text-text-muted">{roleLabel}</div>
          </div>
          <button
            onClick={() => {
              avatar.current?.focus(); // 選單項目會消失；視窗關閉後焦點回到頭像
              setOpen(false);
              setNaming(true);
            }}
            className="block w-full text-left px-3.5 py-2.5 text-[13px] text-text hover:bg-[#f1f5f9] cursor-pointer border-0 bg-transparent"
          >
            {nickname ? '修改暱稱' : '設定暱稱'}
          </button>
          {isAdmin && onAdminClick && (
            <button
              onClick={() => {
                setOpen(false);
                onAdminClick();
              }}
              className="block w-full text-left px-3.5 py-2.5 text-[13px] text-text hover:bg-[#f1f5f9] cursor-pointer border-0 bg-transparent"
            >
              管理員後台
            </button>
          )}
          {onLogout && (
            <button
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="block w-full text-left px-3.5 py-2.5 text-[13px] text-red hover:bg-[#fef2f2] cursor-pointer border-0 bg-transparent"
            >
              登出
            </button>
          )}
        </div>
      )}
      {naming && <NicknameDialog onClose={() => setNaming(false)} />}
    </div>
  );
}

export function NavHeader({
  active,
  onNav,
  search,
  onLogout,
  isAdmin,
  onAdminClick,
  mobile = false,
}: NavHeaderProps) {
  const nickname = useNickname();
  return (
    <header className="hh-header">
      <Brand className="text-[18px] min-[940px]:text-xl" />
      {!mobile && <nav aria-label="主要功能" className="flex items-stretch h-full">
        {sections.map(({id, label}) => (
          <button key={id} onClick={() => onNav(id)} aria-current={active === id ? 'page' : undefined}
            className="hh-nav-item">
            <span className="hidden min-[1120px]:block"><SymbolIcon name={id} /></span>{label}
          </button>
        ))}
      </nav>}
      <div className="ml-auto flex items-center gap-1.5 xl:gap-3 min-w-0">
        {!mobile && search && (
          <label className="hh-local-filter">
            <SearchIcon width={16} height={16} className="shrink-0" />
            <input type="search" aria-label={search.placeholder} value={search.value}
              onChange={e => search.onChange(e.target.value)} placeholder={search.placeholder}
              className="w-full min-w-0 bg-transparent outline-none text-text" />
          </label>
        )}
        <button aria-label="全站搜尋" title="全站搜尋 (Ctrl + K)" onClick={openSearch}
          className="hh-tool">
          <SearchIcon width={19} height={19} />
          <span className={search ? 'hidden min-[1480px]:block' : 'hidden lg:block'}>全站搜尋</span>
          {!search && <kbd className="hidden xl:block border border-border rounded bg-white px-1.5 py-0.5 text-xs text-text-muted">Ctrl K</kbd>}
        </button>
        {isAdmin && onAdminClick && (
          <button onClick={onAdminClick} title="管理員後台" aria-label={mobile ? '後台' : '管理員後台'}
            className="hh-tool">
            <SymbolIcon name="admin" size={19} />
            <span className={search ? 'hidden min-[1536px]:block' : 'hidden min-[1290px]:block'}>管理員後台</span>
          </button>
        )}
        <div className="flex gap-2.5 items-center pl-2 sm:pl-3 sm:border-l border-border shrink-0">
          <AvatarMenu {...{isAdmin, onAdminClick, onLogout, mobile}} />
          <div className="hidden min-[1350px]:block max-w-20">
            <div className="text-[13px] truncate font-semibold text-text">{nickname || (auth.getUsername() ?? 'user')}</div>
            <div className="text-xs text-text-muted">{roleStyle[auth.getRole()].label}</div>
          </div>
        </div>
      </div>
    </header>
  );
}
