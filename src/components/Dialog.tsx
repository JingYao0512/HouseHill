import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { T } from '../tokens';

/** 手機鍵盤彈出時，把視窗限制在鍵盤以上的可見範圍，底部按鈕才按得到。 */
function useKeyboardInset(): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>();
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => {
      const keyboard = view.scale === 1 && window.innerHeight - view.height > 100;
      setStyle(keyboard
        ? { top: view.offsetTop + 8, marginTop: 0, maxHeight: view.height - 16 }
        : undefined);
    };
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, []);
  return style;
}

/**
 * 表單視窗。用原生 <dialog> 鎖定焦點；Esc、點背景、✕ 與 Android 返回鍵都只呼叫 onClose，
 * 由呼叫端決定要不要先確認再關閉。內容要在開啟後取得焦點時，請用 useEffect（不要用 autoFocus）。
 */
export default function Dialog({ title, onClose, footer, wide = false, children }: {
  title: string;
  /** 放大圖片等需要寬度的內容 */
  wide?: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();
  const inset = useKeyboardInset();

  useLayoutEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    if (el.showModal) el.showModal();
    else el.open = true;
    return () => {
      el.close?.();
      opener?.focus();
    };
  }, []);

  // 有焦點的按鈕被換掉時（例如產生中 → 預覽），焦點會掉到 body，拉回視窗內
  useEffect(() => {
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  });

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      style={inset}
      className={(wide ? 'w-[min(980px,calc(100vw-1rem))]' : 'w-[min(640px,calc(100vw-1rem))]') + ` m-auto p-0 max-w-none max-h-[calc(100dvh-1rem)] sm:max-h-[88dvh] overflow-y-auto overflow-x-hidden scrollbar-thin scroll-pt-16 scroll-pb-24 rounded-[14px] bg-white text-text shadow-xl outline-none backdrop:bg-slate-900/45`}
      onKeyDown={(e) => {
        // 輸入法用 Esc 取消選字、下拉選單用 Esc 收合，都交給瀏覽器處理
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.target instanceof HTMLSelectElement) return;
        e.preventDefault();
        onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        // 瀏覽器可能略過 onCancel 直接關閉；是否關閉由呼叫端決定，因此重新開啟
        if (ref.current && !ref.current.open) ref.current.showModal?.();
      }}
      onMouseDown={(e) => { pressedBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex items-center justify-between px-5 py-3.5 sticky top-0 bg-white z-10"
        style={{ borderBottom: `1px solid ${T.border}` }}
      >
        <h2 id={titleId} className="text-[15px] font-bold text-text m-0">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="text-text-muted text-lg bg-transparent border-0 leading-none w-8 h-8 -mr-2"
        >
          ✕
        </button>
      </div>
      <div className="px-4 sm:px-5 py-4 flex flex-col gap-3.5">{children}</div>
      <div
        className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 sticky bottom-0 bg-white z-10"
        style={{ borderTop: `1px solid ${T.border}` }}
      >
        {footer}
      </div>
    </dialog>
  );
}

const BUTTON = {
  primary: 'text-white bg-primary border-primary font-bold',
  plain: 'text-text-sec bg-white border-border font-semibold',
} as const;

export function DialogButton({ kind = 'plain', busy = false, onClick, children }: {
  kind?: keyof typeof BUTTON;
  /** 處理中：仍可取得焦點，但不接受點擊 */
  busy?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-disabled={busy}
      onClick={() => { if (!busy) onClick(); }}
      className={`px-4 py-2 text-[13px] rounded-[8px] border aria-disabled:opacity-60 aria-disabled:cursor-progress ${BUTTON[kind]}`}
    >
      {children}
    </button>
  );
}
