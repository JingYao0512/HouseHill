import { ReportContext, type ReportSource } from './hooks/useReport';
import GlobalSearch from './components/GlobalSearch';
import { useEffect, useRef, useState } from 'react';
import Login from './pages/Login';
import Config from './pages/Config';
import Issues from './pages/Issues';
import IssueCreate from './pages/IssueCreate';
import Requirements from './pages/Requirements';
import Troubleshooting from './pages/Troubleshooting';
import ReleaseNotes from './pages/ReleaseNotes';
import Assistant, { type Msg } from './pages/Assistant';
import Admin from './pages/Admin';
import { auth, checkSessionExpiry, onSessionExpired, type Role } from './api';
import { useHashRoute } from './hooks/useHashRoute';
import { ViewHistory } from './hooks/useViewState';
import type { PageId } from './types';

const EXPIRY_CHECK_MS = 60_000;

// 開頁時先檢查 localStorage 裡的 token 是否已過期 —— 過期就直接進登入頁，
// 不會先進設定指引再卡在「載入失敗」。放在模組層只執行一次：
// 若放在 useState 初始化函式裡，StrictMode 會執行兩次，第二次已讀不到 token 而誤判為未過期。
const EXPIRED_AT_STARTUP = checkSessionExpiry();

export default function App() {
  const [sessionExpired, setSessionExpired] = useState(EXPIRED_AT_STARTUP);
  const [source, setSource] = useState<ReportSource>();
  const [keepDraft, setKeepDraft] = useState(false);
  const chat = useRef<Msg[]>([]);
  const [loggedIn, setLoggedIn] = useState(!!auth.getToken());
  const [route, setRoute] = useHashRoute(loggedIn ? 'config' : 'login');
  const [role, setRole] = useState<Role>(auth.getRole());
  const isAdmin = role === 'admin';
  const isManager = role === 'admin' || role === 'manager';

  // 僅 admin 可進後台；非 admin 直接貼 #/admin 會被導回設定指引
  useEffect(() => {
    if (route === 'admin' && !isAdmin && auth.getToken()) setRoute('config');
  }, [route, isAdmin, setRoute]);

  // 登入失效（API 回 401，或 token 到期）→ 回登入頁並提示
  useEffect(
    () =>
      onSessionExpired(() => {
        setRole('user');
        setSessionExpired(true);
        chat.current = [];
        setSource(undefined);
        setKeepDraft(false);
        setLoggedIn(false);
      }),
    [setRoute]
  );

  // 分頁放著沒動、隔天再切回來時，不必等到點了東西才發現已過期
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkSessionExpiry();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(checkSessionExpiry, EXPIRY_CHECK_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, []);

  const navTo = (id: PageId) => setRoute(id);
  const logout = () => {
    auth.clear();
    setKeepDraft(false);
    chat.current = [];
    setSource(undefined);
    setLoggedIn(false);
    setSessionExpired(false);
    setRole('user');
    setRoute('login', null, true);
  };
  const handleLogin = (r: Role) => {
    setRole(r);
    setSessionExpired(false);
    if (route === 'login') setRoute('config', null, true);
    setLoggedIn(true);
  };
  const goAdmin = isAdmin ? () => setRoute('admin') : undefined;
  const sharedProps = { onNav: navTo, onLogout: logout, isAdmin, isManager, onAdminClick: goAdmin };
  const loginNotice = sessionExpired ? '登入已逾時，請重新登入。' : undefined;

  if (!loggedIn || !auth.getToken() || route === 'login') {
    return <Login onLogin={handleLogin} notice={loginNotice} />;
  }

  const page = () => {
    switch (route) {
      case 'admin':
        return (
          <Admin
            onLogout={logout}
            onBack={() => setRoute('config')}
            onOpenRequirements={() => setRoute('requirements')}
          />
        );

      case 'config':
        return <Config {...sharedProps} />;

      case 'issues':
        return <Issues {...sharedProps} onCreate={() => setRoute('issue-create')} />;

      case 'issue-create':
        return null;

      case 'requirements':
        return <Requirements {...sharedProps} />;

      case 'troubleshooting':
        return <Troubleshooting {...sharedProps} />;

      case 'release-notes':
        return <ReleaseNotes {...sharedProps} />;

      case 'assistant':
        return <Assistant cache={chat} {...sharedProps} />;

      default:
        return <Config {...sharedProps} />;
    }
  };
  const leaveForm = () => {
    setKeepDraft(false);
    setRoute('issues');
  };
  return <ReportContext.Provider value={origin => { setSource(origin); setRoute('issue-create'); }}>
    <ViewHistory page={route}>{page()}</ViewHistory>
    {(keepDraft || route === 'issue-create') &&
      <IssueCreate {...sharedProps} source={source} onConsumed={() => setSource(undefined)} visible={route === 'issue-create'} onDraft={setKeepDraft}
        onDone={leaveForm} onCancel={leaveForm} />}
    <GlobalSearch />
  </ReportContext.Provider>;
}
