import { AlpineView } from '../components/AlpineView';
import { Brand, SymbolIcon } from '../components/Brand';
import { useState } from 'react';
import { T } from '../tokens';
import { useIsMobile } from '../hooks/useMediaQuery';
import { auth, login as apiLogin, registerAccount, ApiError, type Role } from '../api';

interface Props {
  onLogin: (role: Role) => void;
  /** 例如登入逾時後被導回來時的提示 */
  notice?: string;
}

/** 提示訊息（非錯誤）：登入逾時等。輸入帳密送出後若出現錯誤，改顯示錯誤。 */
function LoginNotice({ text, mb }: { text: string; mb: string }) {
  return (
    <div
      role="status"
      className={`rounded-[8px] px-3 py-2 ${mb} text-xs`}
      style={{ background: T.amberBg, border: `1px solid ${T.amberBorder}`, color: '#92400e' }}
    >
      {text}
    </div>
  );
}

function useLoginForm(onLogin: (role: Role) => void) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!username.trim() || !password) {
      setError('請輸入帳號與密碼');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiLogin(username.trim(), password);
      auth.set(res.token, res.username, res.role, res.nickname);
      onLogin(res.role);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '登入失敗，請確認伺服器是否啟動');
    } finally {
      setSubmitting(false);
    }
  };

  return { username, setUsername, password, setPassword, submitting, error, submit };
}

const registerFields = [
  { label: '姓名', ph: '王大明', span: 1, mono: false, name: 'name' },
  { label: '使用者名稱', ph: 'wang.daming', span: 1, mono: true, name: 'username' },
  { label: '電子信箱', ph: 'user@hospital.com', span: 2, mono: false, name: 'email' },
  { label: '所屬單位', ph: '放射科', span: 1, mono: false, name: 'dept' },
  { label: '職稱', ph: '放射科醫師', span: 1, mono: false, name: 'title' },
  { label: '申請原因', ph: '需要查閱 XRESTA 軟體設定指引', span: 2, mono: false, area: true, name: 'reason' },
] as const;

type RegisterFieldName = (typeof registerFields)[number]['name'];

/** 申請帳號：送出後由管理員在後台審核（POST /api/auth/register）。 */
function useRegisterForm(onDone: () => void) {
  const [values, setValues] = useState<Record<RegisterFieldName, string>>({
    name: '',
    username: '',
    email: '',
    dept: '',
    title: '',
    reason: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: RegisterFieldName, v: string) => setValues((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    if (!values.name.trim() || !values.username.trim()) {
      setError('請填寫姓名與使用者名稱');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await registerAccount(values);
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '送出失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  };

  return { values, set, submitting, error, submit };
}

function LoginDesktop({ onLogin, notice }: Props) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [step, setStep] = useState<1 | 2>(1);
  const f = useLoginForm(onLogin);
  const reg = useRegisterForm(() => setStep(2));

  return (
    <div className="hh-login w-full h-full overflow-y-auto bg-bg font-sans grid place-items-center p-6">
      <div className="flex w-full max-w-[948px] rounded-[20px] overflow-hidden border border-border shadow-md">
        <div className="hh-login-art w-[41%] p-9 pt-12 relative shrink-0">
          <Brand className="text-[26px] mb-8" />
          <h1 className="font-bold text-[21px] mb-6 tracking-tight">XRESTA 軟體支援中心</h1>
          <div className="grid gap-4 text-sm text-text-sec font-medium relative z-10">
            {[
              ['config', '查詢設定與參數'],
              ['troubleshooting', '查找故障排除方法'],
              ['issues', '回報異常與追蹤進度'],
              ['release-notes', '查看版本更新紀錄'],
            ].map(([name, label]) => (
              <div key={name} className="flex items-center gap-3"><SymbolIcon name={name} />{label}</div>
            ))}
          </div>
          <AlpineView />
          <p className="absolute bottom-4 left-5 text-xs text-white bg-primary/80 rounded-md px-2 py-1">v0.0.2 (Beta)</p>
        </div>

        <div className="flex-1 bg-white p-8 lg:p-12 min-w-0">
          <div
            className="flex rounded-[10px] p-[3px] mb-8 w-fit"
            style={{ background: '#f1f5f9' }}
          >
            {(['login', 'register'] as const).map((id) => {
              const isActive = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => {
                    setTab(id);
                    setStep(1);
                  }}
                  className="px-7 py-2.5 border-0 cursor-pointer text-[13px] font-semibold rounded-lg transition-all duration-200"
                  style={{
                    background: isActive ? 'white' : 'transparent',
                    color: isActive ? T.text : T.textMuted,
                    boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {id === 'login' ? '登入' : '申請帳號'}
                </button>
              );
            })}
          </div>

          {tab === 'login' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                f.submit();
              }}
            >
              <div className="mb-7">
                <div className="text-[22px] font-extrabold text-text tracking-[-0.4px] mb-1.5">
                  歡迎回來
                </div>
                <div className="text-sm text-text-muted">請輸入您的帳號資訊以登入系統</div>
              </div>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-text-sec mb-1.5">
                  使用者名稱
                </label>
                <input
                  value={f.username}
                  onChange={(e) => f.setUsername(e.target.value)}
                  autoComplete="username"
                  className="w-full px-4 py-3 rounded-[10px] text-sm font-mono outline-none text-text"
                  style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                  placeholder="your.username"
                />
              </div>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-text-sec mb-1.5">密碼</label>
                <input
                  type="password"
                  value={f.password}
                  onChange={(e) => f.setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-4 py-3 rounded-[10px] text-sm outline-none text-text"
                  style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                  placeholder="••••••••"
                />
              </div>
              {notice && !f.error && <LoginNotice text={notice} mb="mb-3" />}
              {f.error && (
                <div
                  className="rounded-[8px] px-3 py-2 mb-3 text-xs"
                  style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
                >
                  {f.error}
                </div>
              )}
              <button
                type="submit"
                disabled={f.submitting}
                className="w-full py-3.5 mt-2 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold tracking-[0.3px]"
                style={{
                  cursor: f.submitting ? 'progress' : 'pointer',
                  opacity: f.submitting ? 0.7 : 1,
                  boxShadow: T.shadowBtn,
                }}
              >
                {f.submitting ? '登入中…' : '登入'}
              </button>
              <p className="text-center mt-4 text-xs text-text-muted">
                尚未有帳號？{' '}
                <span
                  onClick={() => setTab('register')}
                  className="text-accent cursor-pointer font-semibold"
                >
                  申請帳號
                </span>
              </p>
            </form>
          ) : step === 1 ? (
            <>
              <div className="mb-6">
                <div className="text-[22px] font-extrabold text-text tracking-[-0.4px] mb-1.5">
                  申請帳號
                </div>
                <div className="text-[13px] text-text-muted">
                  送出後由管理員審核，請記下申請的使用者名稱。
                </div>
              </div>
              <div
                className="rounded-[8px] px-3.5 py-2.5 mb-5 text-xs flex gap-2 items-start"
                style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1' }}
              >
                <span className="flex-shrink-0">ⓘ</span>
                <span>
                  帳號僅限醫療院所內部人員使用。若要查詢進度，請聯絡管理員。
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4">
                {registerFields.map((field) => (
                  <div
                    key={field.name}
                    className="mb-3.5"
                    style={{ gridColumn: field.span === 2 ? '1 / -1' : 'auto' }}
                  >
                    <label className="block text-xs font-semibold text-text-sec mb-1">
                      {field.label}
                    </label>
                    {'area' in field && field.area ? (
                      <textarea
                        value={reg.values[field.name]}
                        onChange={(e) => reg.set(field.name, e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-[8px] text-[13px] outline-none resize-none h-[72px]"
                        style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                        placeholder={field.ph}
                      />
                    ) : (
                      <input
                        value={reg.values[field.name]}
                        onChange={(e) => reg.set(field.name, e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-[8px] text-[13px] outline-none ${field.mono ? 'font-mono' : ''
                          }`}
                        style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                        placeholder={field.ph}
                      />
                    )}
                  </div>
                ))}
              </div>
              {reg.error && (
                <div
                  className="rounded-[8px] px-3 py-2 mb-2 text-xs"
                  style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
                >
                  {reg.error}
                </div>
              )}
              <div className="flex gap-2.5 mt-1">
                <button
                  onClick={() => setTab('login')}
                  className="px-6 py-2.5 bg-white text-text-sec rounded-[10px] text-[13px] font-semibold cursor-pointer"
                  style={{ border: `1px solid ${T.border}` }}
                >
                  取消
                </button>
                <button
                  onClick={reg.submit}
                  disabled={reg.submitting}
                  className="flex-1 py-3 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {reg.submitting ? '送出中…' : '送出申請'}
                </button>
              </div>
            </>
          ) : (
            <div className="text-center py-10">
              <div
                className="w-16 h-16 rounded-full bg-green-bg mx-auto mb-5 flex items-center justify-center text-[28px]"
                style={{ border: `2px solid ${T.greenBorder}` }}
              >
                ✓
              </div>
              <div className="text-xl font-extrabold text-text mb-2">申請已送出</div>
              <div className="text-sm text-text-muted leading-[1.7] max-w-[320px] mx-auto mb-7">
                請聯絡管理員，提供使用者名稱以確認審核結果與登入方式。
              </div>
              <button
                onClick={() => {
                  setTab('login');
                  setStep(1);
                }}
                className="px-8 py-2.5 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold cursor-pointer"
              >
                返回登入
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LoginMobile({ onLogin, notice }: Props) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [step, setStep] = useState<1 | 2>(1);
  const f = useLoginForm(onLogin);
  const reg = useRegisterForm(() => setStep(2));

  return (
    <div className="hh-login h-full relative overflow-hidden bg-[#eaf3ff] font-sans">
      <AlpineView />
      <div className="h-full overflow-y-auto px-5 pt-10 pb-8 relative z-10">
        <div className="text-center mb-7">
          <Brand className="justify-center text-2xl mb-2" />
          <div className="text-sm text-text-sec">XRESTA 軟體支援中心</div>
        </div>
        <div
          className="bg-white rounded-2xl border border-border overflow-hidden"
          style={{ boxShadow: T.shadowMd }}
        >
          <div className="flex border-b border-border bg-bg">
            {(['login', 'register'] as const).map((id) => {
              const isActive = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => {
                    setTab(id);
                    setStep(1);
                  }}
                  className="flex-1 py-3 border-0 bg-transparent text-[13px] font-semibold cursor-pointer transition-all duration-150"
                  style={{
                    color: isActive ? T.text : T.textMuted,
                    borderBottom: isActive ? `2px solid ${T.primary}` : '2px solid transparent',
                  }}
                >
                  {id === 'login' ? '登入' : '申請帳號'}
                </button>
              );
            })}
          </div>
          <div className="px-5 pt-5 pb-6">
            {tab === 'login' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  f.submit();
                }}
              >
                <div className="mb-3.5">
                  <label className="block text-xs font-semibold text-text-sec mb-1">
                    使用者名稱
                  </label>
                  <input
                    value={f.username}
                    onChange={(e) => f.setUsername(e.target.value)}
                    autoComplete="username"
                    className="w-full px-3.5 py-3 rounded-[10px] text-[15px] font-mono outline-none text-text"
                    style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                    placeholder="your.username"
                  />
                </div>
                <div className="mb-3.5">
                  <label className="block text-xs font-semibold text-text-sec mb-1">密碼</label>
                  <input
                    type="password"
                    value={f.password}
                    onChange={(e) => f.setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full px-3.5 py-3 rounded-[10px] text-[15px] outline-none text-text"
                    style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                    placeholder="••••••••"
                  />
                </div>
                {notice && !f.error && <LoginNotice text={notice} mb="mb-2" />}
                {f.error && (
                  <div
                    className="rounded-[8px] px-3 py-2 mb-2 text-xs"
                    style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
                  >
                    {f.error}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={f.submitting}
                  className="w-full py-3.5 mt-1.5 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-[15px] font-bold"
                  style={{
                    cursor: f.submitting ? 'progress' : 'pointer',
                    opacity: f.submitting ? 0.7 : 1,
                    boxShadow: T.shadowBtn,
                  }}
                >
                  {f.submitting ? '登入中…' : '登入'}
                </button>
              </form>
            ) : step === 1 ? (
              <>
                <div
                  className="rounded-lg px-3 py-2 mb-3.5 text-xs leading-relaxed"
                  style={{ background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0369a1' }}
                >
                  送出後由管理員審核，請記下申請的使用者名稱。
                </div>
                {(
                  [
                    { label: '姓名', ph: '王大明', name: 'name' },
                    { label: '使用者名稱', ph: 'wang.daming', mono: true, name: 'username' },
                    { label: '電子信箱', ph: 'user@hospital.com', name: 'email' },
                    { label: '所屬單位', ph: '放射科', name: 'dept' },
                    { label: '職稱', ph: '放射科醫師', name: 'title' },
                  ] as const
                ).map((field) => (
                  <div key={field.label} className="mb-3">
                    <label className="block text-xs font-semibold text-text-sec mb-1">
                      {field.label}
                    </label>
                    <input
                      value={reg.values[field.name]}
                      onChange={(e) => reg.set(field.name, e.target.value)}
                      className={`w-full px-3.5 py-2.5 rounded-lg text-[15px] outline-none ${'mono' in field && field.mono ? 'font-mono' : ''
                        }`}
                      style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                      placeholder={field.ph}
                    />
                  </div>
                ))}
                <div className="mb-3.5">
                  <label className="block text-xs font-semibold text-text-sec mb-1">
                    申請原因
                  </label>
                  <textarea
                    value={reg.values.reason}
                    onChange={(e) => reg.set('reason', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg text-[15px] outline-none resize-none h-[72px]"
                    style={{ border: `1.5px solid ${T.border}`, background: '#fafafa' }}
                    placeholder="請簡述申請原因"
                  />
                </div>
                {reg.error && (
                  <div
                    className="rounded-[8px] px-3 py-2 mb-2 text-xs"
                    style={{ background: T.redBg, border: `1px solid ${T.redBorder}`, color: T.red }}
                  >
                    {reg.error}
                  </div>
                )}
                <button
                  onClick={reg.submit}
                  disabled={reg.submitting}
                  className="w-full py-3.5 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-[15px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {reg.submitting ? '送出中…' : '送出申請'}
                </button>
              </>
            ) : (
              <div className="text-center pt-5 pb-2">
                <div
                  className="w-14 h-14 rounded-full bg-green-bg mx-auto mb-4 flex items-center justify-center text-2xl"
                  style={{ border: `2px solid ${T.greenBorder}` }}
                >
                  ✓
                </div>
                <div className="text-[17px] font-extrabold text-text mb-2">申請已送出</div>
                <div className="text-[13px] text-text-muted leading-[1.7] mb-5">
                  請聯絡管理員，提供使用者名稱以確認審核結果與登入方式。
                </div>
                <button
                  onClick={() => {
                    setTab('login');
                    setStep(1);
                  }}
                  className="w-full py-3 bg-accent hover:bg-accent-strong transition-colors text-white border-0 rounded-[10px] text-sm font-bold cursor-pointer"
                >
                  返回登入
                </button>
              </div>
            )}
          </div>
        </div>
        <p className="text-center mt-4 text-xs text-primary">HouseHill v0.0.2 (Beta)</p>
      </div>
    </div>
  );
}

export default function Login(props: Props) {
  const isMobile = useIsMobile();
  return isMobile ? <LoginMobile {...props} /> : <LoginDesktop {...props} />;
}
