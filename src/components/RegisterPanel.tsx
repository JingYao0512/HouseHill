import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, MAX_NICKNAME, registerAccount } from '../api';
import { charCount } from '../requirementForm';
import { T } from '../tokens';
import { FieldError } from './RequirementFields';

const MIN_PASSWORD = 8;

const FIELDS = [
  { name: 'name', label: '名稱（暱稱）', type: 'text', placeholder: '例如 小明', autoComplete: 'nickname', mono: false },
  { name: 'username', label: '帳號', type: 'text', placeholder: '3～32 個英文字母、數字、_ 或 -', autoComplete: 'username', mono: true },
  { name: 'password', label: '密碼', type: 'password', placeholder: `至少 ${MIN_PASSWORD} 個字元`, autoComplete: 'new-password', mono: false },
  { name: 'confirm', label: '確認密碼', type: 'password', placeholder: '再輸入一次密碼', autoComplete: 'new-password', mono: false },
] as const;

type Field = (typeof FIELDS)[number]['name'];
type Values = Record<Field, string>;

/** 找出第一個要修正的欄位；規則與後端 POST /api/auth/register 一致 */
function findProblem(v: Values): { field: Field; text: string } | null {
  const count = charCount(v.name);
  if (!count) return { field: 'name', text: '請輸入名稱。' };
  if (count > MAX_NICKNAME) return { field: 'name', text: `名稱最多 ${MAX_NICKNAME} 字，目前 ${count} 字。` };
  if (!v.username.trim()) return { field: 'username', text: '請輸入帳號。' };
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(v.username.trim())) {
    return { field: 'username', text: '帳號須為 3～32 個英文字母、數字、_ 或 -。' };
  }
  if (!v.password) return { field: 'password', text: '請輸入密碼。' };
  if ([...v.password].length < MIN_PASSWORD) return { field: 'password', text: `密碼至少要 ${MIN_PASSWORD} 個字元。` };
  if (v.confirm !== v.password) return { field: 'confirm', text: '兩次輸入的密碼不一樣，請再確認。' };
  return null;
}

interface Props {
  /** 手機版：外層已有標題列，不再重複標題與取消按鈕 */
  compact?: boolean;
  done: boolean;
  onDone: () => void;
  onBack: () => void;
}

/** 申請帳號：密碼由申請人自己設定，管理員核准後即可登入。 */
export default function RegisterPanel({ compact = false, done, onDone, onBack }: Props) {
  return done ? <Submitted compact={compact} onBack={onBack} /> : <RegisterForm compact={compact} onDone={onDone} onBack={onBack} />;
}

function RegisterForm({ compact, onDone, onBack }: { compact: boolean; onDone: () => void; onBack: () => void }) {
  const id = useId();
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [values, setValues] = useState<Values>({ name: '', username: '', password: '', confirm: '' });
  const [error, setError] = useState<{ field?: Field; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const problem = findProblem(values);
    setError(problem);
    if (problem) {
      inputs.current[problem.field]?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await registerAccount({ name: values.name.trim(), username: values.username.trim(), password: values.password });
      onDone();
    } catch (err) {
      setError({ text: err instanceof ApiError ? err.message : '送出失敗，請稍後再試。' });
      setSubmitting(false);
    }
  };

  const hint = '送出後由管理員審核，核准後就能用這組帳號和密碼登入。';
  return (
    <form onSubmit={submit} noValidate>
      {compact ? (
        <p
          className="rounded-lg px-3 py-2 m-0 mb-3.5 text-xs leading-relaxed"
          style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1' }}
        >
          {hint}
        </p>
      ) : (
        <>
          <div className="text-[22px] font-extrabold text-text tracking-[-0.4px] mb-1.5">申請帳號</div>
          <div className="text-[13px] text-text-muted mb-4">{hint}</div>
          <div
            className="rounded-[8px] px-3.5 py-2.5 mb-5 text-xs flex gap-2 items-start"
            style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1' }}
          >
            <span className="flex-shrink-0">ⓘ</span>
            <span>帳號僅限醫療院所內部人員使用。若要查詢進度，請聯絡管理員。</span>
          </div>
        </>
      )}
      {FIELDS.map((f) => (
        <div key={f.name} className={compact ? 'mb-3.5' : 'mb-4'}>
          <label htmlFor={`${id}-${f.name}`} className="block font-semibold text-text-sec mb-1.5">{f.label}</label>
          <input
            id={`${id}-${f.name}`}
            ref={(el) => { inputs.current[f.name] = el; }}
            type={f.type}
            value={values[f.name]}
            onChange={(e) => {
              setValues((v) => ({ ...v, [f.name]: e.target.value }));
              setError(null);
            }}
            autoComplete={f.autoComplete}
            autoCapitalize="none"
            spellCheck={false}
            placeholder={f.placeholder}
            aria-invalid={error?.field === f.name}
            aria-describedby={error?.field === f.name ? `${id}-error` : undefined}
            className={`w-full py-3 rounded-[10px] outline-none text-text ${compact ? 'px-3.5 text-[15px]' : 'px-4 text-sm'} ${f.mono && values[f.name] ? 'font-mono' : ''}`}
            style={{ border: `1.5px solid ${error?.field === f.name ? T.red : T.border}`, background: '#fafafa' }}
          />
          {error?.field === f.name && <FieldError id={`${id}-error`}>{error.text}</FieldError>}
        </div>
      ))}
      {error && !error.field && (
        <div
          role="alert"
          className="rounded-[8px] px-3 py-2 mb-3 text-xs"
          style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
        >
          {error.text}
        </div>
      )}
      <div className="flex gap-2.5 mt-2">
        {!compact && (
          <button
            type="button"
            onClick={onBack}
            className="px-6 py-2.5 bg-white text-text-sec rounded-[10px] text-[13px] font-semibold cursor-pointer"
            style={{ border: `1px solid ${T.border}` }}
          >
            取消
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 py-3.5 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold cursor-pointer disabled:opacity-60"
        >
          {submitting ? '送出中…' : '送出申請'}
        </button>
      </div>
    </form>
  );
}

function Submitted({ compact, onBack }: { compact: boolean; onBack: () => void }) {
  return (
    <div className={`text-center ${compact ? 'pt-5 pb-2' : 'py-10'}`}>
      <div
        className="w-16 h-16 rounded-full bg-green-bg mx-auto mb-5 flex items-center justify-center text-[28px]"
        style={{ border: `2px solid ${T.greenBorder}` }}
      >
        ✓
      </div>
      <div className="text-xl font-extrabold text-text mb-2">申請已送出</div>
      <div className="text-sm text-text-muted leading-[1.7] max-w-[320px] mx-auto mb-7">
        請通知管理員審核，核准後就能用剛才設定的帳號和密碼登入。
      </div>
      <button
        type="button"
        onClick={onBack}
        className={`py-3 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold cursor-pointer ${compact ? 'w-full' : 'px-8'}`}
      >
        返回登入
      </button>
    </div>
  );
}
