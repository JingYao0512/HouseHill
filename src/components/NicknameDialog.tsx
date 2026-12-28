import { useEffect, useId, useRef, useState } from 'react';
import { MAX_NICKNAME, auth, updateNickname } from '../api';
import { charCount } from '../requirementForm';
import { errMsg } from './AdminUploadParts';
import Dialog, { DialogButton } from './Dialog';
import { FieldError, INPUT_CLS } from './RequirementFields';

/** 設定自己的暱稱；留空代表不使用暱稱 */
export default function NicknameDialog({ onClose }: { onClose: () => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(auth.getNickname);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const count = charCount(value);
  const problem = count > MAX_NICKNAME ? `暱稱最多 ${MAX_NICKNAME} 字，目前 ${count} 字，請縮短。` : failed;

  const save = async () => {
    if (saving) return;
    if (count > MAX_NICKNAME) {
      input.current?.focus();
      return;
    }
    setSaving(true);
    setFailed('');
    try {
      await updateNickname(value);
      onClose();
    } catch (e) {
      setFailed(`暱稱沒有變更：${errMsg(e)}`);
      setSaving(false);
    }
  };

  return (
    <Dialog title="設定暱稱" onClose={onClose} footer={
      <>
        <DialogButton onClick={onClose}>取消</DialogButton>
        <DialogButton kind="primary" busy={saving} onClick={save}>{saving ? '儲存中…' : '儲存'}</DialogButton>
      </>
    }>
      <div>
        <label htmlFor={id} className="block text-sm font-bold text-text mb-1.5">暱稱</label>
        <input
          id={id} ref={input} value={value} className={INPUT_CLS} autoComplete="off" placeholder="例如 小明"
          aria-invalid={!!problem} aria-describedby={`${id}-count ${id}-hint ${id}-error`}
          onChange={(e) => { setValue(e.target.value); setFailed(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) save(); }}
        />
        <div id={`${id}-count`} className="text-[11px] text-text-muted text-right">{count} / {MAX_NICKNAME} 字</div>
        {problem && <FieldError id={`${id}-error`}>{problem}</FieldError>}
      </div>
      <p id={`${id}-hint`} className="text-xs text-text-sec leading-[1.6] m-0">
        提出需求時會自動帶入為提出者，所有登入者都看得到。留空則顯示帳號 {auth.getUsername()}。
        之後再改暱稱，已帶入暱稱的需求不會跟著改。
      </p>
    </Dialog>
  );
}
