/**
 * api.ts — Thin client for the HouseHill Flask backend.
 *
 * Configure the backend URL with VITE_API_BASE_URL at build/dev time
 * (e.g. `VITE_API_BASE_URL=http://192.168.1.10:5000 npm run dev`).
 * An empty value means "same address as this page": on Cloudflare the Worker
 * relays /api/* to the backend (see apiBase.ts and worker/index.ts).
 */

// Production default: the public App Engine backend. Override locally with
//   VITE_API_BASE_URL=http://localhost:5000 npm run dev
const API_BASE: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ??
  'https://househill.de.r.appspot.com';

const TOKEN_KEY = 'summit_token';
const USERNAME_KEY = 'summit_username';
const ROLE_KEY = 'summit_role';
const NICKNAME_KEY = 'summit_nickname';

export type Role = 'user' | 'manager' | 'admin';

function readRole(): Role {
  const r = localStorage.getItem(ROLE_KEY);
  return r === 'admin' || r === 'manager' || r === 'user' ? r : 'user';
}

const nicknameListeners = new Set<() => void>();

/** 訂閱自己的暱稱變更（含其他分頁）；回傳取消訂閱的函式。 */
export function onNicknameChange(fn: () => void): () => void {
  nicknameListeners.add(fn);
  window.addEventListener('storage', fn);
  return () => {
    nicknameListeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

export const auth = {
  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  getUsername(): string | null {
    return localStorage.getItem(USERNAME_KEY);
  },
  /** 沒有設定時為空字串 */
  getNickname(): string {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  },
  setNickname(nickname = '') {
    localStorage.setItem(NICKNAME_KEY, nickname);
    nicknameListeners.forEach((fn) => fn());
  },
  getRole: readRole,
  set(token: string, username: string, role: Role = 'user', nickname = '') {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USERNAME_KEY, username);
    localStorage.setItem(ROLE_KEY, role);
    auth.setNickname(nickname);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USERNAME_KEY);
    localStorage.removeItem(ROLE_KEY);
    localStorage.removeItem(NICKNAME_KEY);
  },
  // admin = 管理員（帳號管理）；manager = 開發者（含 admin），可編輯內容。
  isAdmin(): boolean {
    return readRole() === 'admin';
  },
  isManager(): boolean {
    return readRole() !== 'user';
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** 後端錯誤代碼（目前只有 AI 端點提供） */
    public code = '',
    /** 429／503 建議的等待秒數；未提供為 0 */
    public retryAfter = 0
  ) {
    super(message);
  }
}

// ── 登入逾時 ──────────────────────────────────────────────────────────
// token 存在 localStorage，關掉瀏覽器再打開仍會「看起來已登入」。token 一旦過期，
// 後端每個 API 都回 401，畫面就卡在載入失敗。所以：
//   1. 開頁、切回分頁、每分鐘檢查一次 token 的 exp，過期就登出（checkSessionExpiry）
//   2. 任何帶 token 的請求收到 401，也視為登入失效（handleUnauthorized）
// 兩者都會清掉登入資料並通知 App 回到登入頁。

/** 這些端點的 401 是「帳密錯誤」，不是登入逾時。 */
const CREDENTIAL_PATHS = new Set(['/api/auth/login', '/api/auth/change-password']);

const expiredListeners = new Set<() => void>();

/** App 訂閱登入失效事件；回傳取消訂閱的函式。 */
export function onSessionExpired(fn: () => void): () => void {
  expiredListeners.add(fn);
  return () => {
    expiredListeners.delete(fn);
  };
}

function expireSession() {
  // 同時有多個請求回 401 時只通知一次
  if (!auth.getToken()) return;
  auth.clear();
  expiredListeners.forEach((fn) => fn());
}

/** 讀 JWT 的 exp（毫秒）。只用來提早發現過期，不驗簽 —— 真正的驗證在後端。無法解析回 0。 */
function tokenExpiresAt(token: string): number {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '=')));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/** token 已過期（或格式不對）就登出並通知 App；回傳是否因此登出。 */
export function checkSessionExpiry(): boolean {
  const token = auth.getToken();
  if (token && tokenExpiresAt(token) <= Date.now()) {
    expireSession();
    return true;
  }
  return false;
}

function handleUnauthorized(status: number, path: string, sentToken: boolean) {
  if (status === 401 && sentToken && !CREDENTIAL_PATHS.has(path)) expireSession();
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = auth.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  if (res.status === 204) return undefined as T;

  let payload: unknown = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) payload = await res.json().catch(() => null);

  if (!res.ok) {
    handleUnauthorized(res.status, path, !!token);
    const detail = (payload && typeof payload === 'object' ? payload : {}) as { error?: string; code?: string };
    throw new ApiError(
      res.status,
      detail.error || `${method} ${path} failed (${res.status})`,
      detail.code,
      Number(res.headers.get('Retry-After')) || 0
    );
  }

  return payload as T;
}

export const api = {
  base: API_BASE,
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) => request<T>('POST', path, body, signal),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/** multipart 上傳：不可自行設 Content-Type，瀏覽器需自動帶 boundary。 */
async function sendForm<T>(method: 'POST' | 'PUT', path: string, form: FormData): Promise<T> {
  const token = auth.getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    handleUnauthorized(res.status, path, !!token);
    const msg = (payload as { error?: string } | null)?.error;
    throw new ApiError(res.status, msg || `上傳失敗（HTTP ${res.status}）`);
  }
  return payload as T;
}

function fileForm(file: File): FormData {
  const fd = new FormData();
  fd.append('file', file);
  return fd;
}

// ── Typed endpoint helpers ────────────────────────────────────────────

export interface LoginResponse {
  token: string;
  username: string;
  role: Role;
  nickname?: string;
}

export const login = (username: string, password: string) =>
  api.post<LoginResponse>('/api/auth/login', { username, password });

/** 與後端 auth.MAX_NICKNAME_LEN 一致 */
export const MAX_NICKNAME = 20;

/** 重新讀取自己的暱稱（可能在其他裝置改過）；讀不到就沿用原本的 */
export async function refreshNickname(): Promise<void> {
  const token = auth.getToken();
  const me = await api.get<{ nickname?: string }>('/api/auth/me').catch(() => null);
  // 等待期間可能已登出或換了帳號
  if (me && auth.getToken() === token) auth.setNickname(me.nickname);
}

/** 儲存自己的暱稱；空字串代表不使用暱稱 */
export async function updateNickname(nickname: string): Promise<void> {
  const token = auth.getToken();
  const saved = await api.patch<{ nickname: string }>('/api/auth/me', { nickname });
  if (auth.getToken() === token) auth.setNickname(saved.nickname);
}

export interface ConfigItem {
  section: string;
  key: string;
  description: string;
  attribute: string;
  options: string;
  default: string;
  ui_settable: string;
}

export type WorkbookData = Record<string, ConfigItem[]>;

export const fetchConfig = (signal?: AbortSignal) =>
  api.get<WorkbookData>('/api/config', signal);

// ── 設定檔上傳（admin）──────────────────────────────────────────────
// 先 preview 看差異（不寫入），確認後再 PUT 取代。

/** cloud＝後台上傳、存在雲端；bundled＝隨部署提供的內建檔；local＝本機檔案。 */
export type ConfigSource = 'cloud' | 'bundled' | 'local';

export interface SheetCount {
  name: string;
  items: number;
}

export interface ConfigInfo {
  product_version?: string;
  source: ConfigSource;
  storage: 'gcs' | 'local';
  filename: string;
  updated_at: string;
  updated_by: string;
  sheets: SheetCount[];
  total_items: number;
}

export interface ConfigDiff {
  added: number;
  removed: number;
  changed: number;
  /** 各列最多 50 筆，格式「分頁 / [區段] Key」 */
  added_keys: string[];
  removed_keys: string[];
  changed_keys: string[];
  sheets_added: string[];
  sheets_removed: string[];
}

export interface ConfigPreview {
  using_fallback?: boolean;
  revision: string;
  product_version?: string;
  references_checked?: boolean;
  reference_warnings?: { slug: string; title: string; key: string; matches: number }[];
  /** 新檔案裡還沒有分類的項目（完整位置） */
  unsorted?: string[];
  filename: string;
  size: number;
  sheets: SheetCount[];
  total_items: number;
  diff: ConfigDiff;
}

export const fetchConfigInfo = (signal?: AbortSignal) =>
  api.get<ConfigInfo>('/api/config/info', signal);

export const previewConfigUpload = (file: File) =>
  sendForm<ConfigPreview>('POST', '/api/config/preview', fileForm(file));

export const replaceConfig = (file: File, revision: string, version: string) => {
  const data = fileForm(file);
  data.append('revision', revision);
  data.append('product_version', version.trim());
  return sendForm<ConfigInfo>('PUT', '/api/config', data);
};

export async function exportConfig(revision?: string) {
  const path = '/api/config/export' + (revision ? '?revision=' + encodeURIComponent(revision) : '');
  const token = auth.getToken();
  const res = await fetch(API_BASE + path, { headers: token ? {Authorization: 'Bearer ' + token} : {} });
  if (!res.ok) {
    handleUnauthorized(res.status, path, !!token);
    throw new ApiError(res.status, res.status === 409 ? '設定已變更，請重新預覽後再取代。' : '無法匯出目前設定，尚未取代任何內容。');
  }
  return new File([await res.arrayBuffer()], 'XRESTAConfig.xlsx', {type: res.headers.get('Content-Type') ?? ''});
}

// 設定指引的兩層分類：所有登入者可讀，只有 admin 可改。
// 分類和 Excel 分開保存，重新上傳不會遺失；沒有歸屬的項目在 unsorted（尚未分類）。
export interface ConfigCategory {
  id: string;
  name: string;
  note: string;
  subs: { id: string; name: string }[];
}

export interface ConfigCategories {
  /** 依首頁方塊的順序；最後兩個固定是 retired（已廢除）與 unsorted（尚未分類） */
  categories: ConfigCategory[];
  /** 每個設定項目一筆，順序就是第三層的顯示順序；path 是軟體介面裡的選單位置 */
  placements: { uid: string; category: string; sub: string; path: string }[];
  product_version?: string;
}

export const fetchConfigCategories = (signal?: AbortSignal) =>
  api.get<ConfigCategories>('/api/config/categories', signal);

/** 一次改一件事：移動項目、設定選單位置，或調整第一層方塊的順序。回傳改完的完整分類。 */
export const changeConfigCategories = (
  change: { uids: string[]; category: string; sub: string } | { uids: string[]; path: string } | { order: string[] }
) => api.patch<ConfigCategories>('/api/config/categories', change);

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type IssueStatus = 'open' | 'in-progress' | 'resolved';

export interface IssueComment {
  id: string;
  author: string;
  text: string;
  created_at: string;
}

export interface IssueContext {
  software?: RequirementSoftware | '';
  affected_version?: string;
  scenario?: string;
  article_slug?: string;
}
export interface IssueHandling {
  assignee?: string;
  cause?: string;
  resolution?: string;
  fixed_version?: string;
  requirement_id?: string;
}
export interface Issue extends IssueContext, IssueHandling {
  reporter?: string;
  history?: { actor: string; at: string; fields: string[]; status?: IssueStatus;
    assignee?: string; fixed_version?: string; reason?: string }[];
  id: string;
  title: string;
  description: string;
  severity: Severity;
  related_config_key: string;
  status: IssueStatus;
  /** 留言存在 issue 文件內，列表即帶回，不需另外請求。 */
  comments?: IssueComment[];
  created_at: string;
  updated_at: string;
}

export interface IssueStats {
  total: number;
  by_status: Record<string, number>;
  by_severity: Record<string, number>;
  recent: Issue[];
}

export const fetchIssues = (
  params: { q?: string; severity?: string; status?: string; fixed_version?: string; requirement_id?: string } = {},
  signal?: AbortSignal
) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.fixed_version) search.set('fixed_version', params.fixed_version);
  if (params.requirement_id) search.set('requirement_id', params.requirement_id);
  if (params.severity) search.set('severity', params.severity);
  if (params.status) search.set('status', params.status);
  const qs = search.toString();
  return api.get<Issue[]>(`/api/issues${qs ? `?${qs}` : ''}`, signal);
};

export const fetchIssue = (id: string, signal?: AbortSignal) =>
  api.get<Issue>(`/api/issues/${encodeURIComponent(id)}`, signal);

export const fetchIssueStats = (signal?: AbortSignal) =>
  api.get<IssueStats>('/api/issues/stats', signal);

export const createIssue = (data: IssueContext & {
  title: string;
  description: string;
  severity: Severity;
  related_config_key?: string;
}) => api.post<Issue>('/api/issues', data);

export const issueAssignees = (signal?: AbortSignal) => api.get<string[]>('/api/issues/assignees', signal);
export const reopenIssue = (id: string, reason: string) => api.post<Issue>(`/api/issues/${id}/reopen`, { reason });

export const updateIssue = (id: string, data: IssueHandling & Partial<Pick<Issue, 'title' | 'description' | 'severity' | 'status' | 'related_config_key'>>) =>
  api.patch<Issue>(`/api/issues/${id}`, data);

/** 更新狀態需 manager 以上（後端 @manager_required）。 */
export const updateIssueStatus = (id: string, status: IssueStatus) =>
  api.patch<Issue>(`/api/issues/${id}`, { status });

/** 留言開放給任何登入者。 */
export const addIssueComment = (id: string, text: string) =>
  api.post<Issue>(`/api/issues/${id}/comments`, { text });

// ── 異常回報附件 ─────────────────────────────────────────────────────
// name 為儲存識別碼。舊版伺服器沒有提供 display_name 時沿用 name。
export interface IssueAttachment extends ArticleAttachment {
  display_name?: string;
}

export async function fetchIssueAttachment(issueId: string, name: string, signal?: AbortSignal) {
  return fetchFile(`/api/issues/attachments/${encodeURIComponent(issueId)}/${encodeURIComponent(name)}`, signal);
}

export const fetchIssueAttachments = (issueId: string, signal?: AbortSignal) =>
  api.get<IssueAttachment[]>(`/api/issues/${encodeURIComponent(issueId)}/attachments`, signal);

/** 後端一次收一個檔（欄位名 file）。 */
export async function uploadIssueAttachment(
  issueId: string,
  file: File
): Promise<{ filename: string }> {
  return sendForm<{ filename: string }>(
    'POST',
    `/api/issues/${encodeURIComponent(issueId)}/attachments`,
    fileForm(file)
  );
}

export const deleteIssueAttachment = (issueId: string, filename: string) =>
  api.del<void>(
    `/api/issues/${encodeURIComponent(issueId)}/attachments/${encodeURIComponent(filename)}`
  );

// ── Requirements (需求管理) ──────────────────────────────────────────
// 讀取與提出（建立）開放給登入者；更新/刪除限 manager 以上（後端 @manager_required，否則回 403）。
// 一般使用者提出時後端只收：標題、內容、需求來源、希望完成日、急迫性、軟體、區域。
// App 是主檔：Excel 匯入只新增需求，之後的進度、負責人、預計完成日都在 App 裡維護。

export type RequirementStatus = 'pending' | 'in-progress' | 'done' | 'on-hold' | 'rejected';
export type RequirementPriority = 'high' | 'medium' | 'low';
export type RequirementSoftware = 'human' | 'vet' | 'hcr' | 'viewer';
export type RequirementRegion =
  | 'taiwan' | 'asia' | 'east-asia' | 'india' | 'europe' | 'americas' | 'middle-east';

/** 畫面顯示/編輯的欄位 */
export interface Requirement {
  id: string;
  /** 標題；匯入與舊資料可能沒有，顯示時用 requirementTitle() */
  title?: string;
  content: string;
  submitted_date: string;
  priority: RequirementPriority;
  /** 版本 */
  target_version: string;
  /** 舊資料可能為空字串（未指定） */
  software: RequirementSoftware | '';
  /** 區域；匯入與舊資料可能沒有（未指定） */
  region?: RequirementRegion | '';
  /** 舊資料可能殘留 evaluating，顯示時用 reqmtStatusOf() 容錯 */
  status: RequirementStatus;
  assignee: string;
  /** 開發編號（JIRA） */
  dev_id: string;
  /** 開發者備註（例如 commit）；只在編輯時顯示。後端只回傳給 manager 以上，沒填過也沒有此欄 */
  dev_notes?: string;
  /** 預計完成日 YYYY-MM-DD；開發端評估後填寫。有值＝已排入行程表 */
  due_date: string;
  /** 完成日期 YYYY-MM-DD；實際完成的日期。舊資料可能沒有此欄 */
  completed_date?: string;
  /** 軟體版本；提出者填寫，客戶目前使用的版本。舊資料可能沒有此欄 */
  software_version?: string;
  /** 需求來源（通常是客戶名稱）；舊資料可能沒有此欄 */
  requester?: string;
  /** 希望完成日 YYYY-MM-DD；提出者填寫。舊資料可能沒有此欄 */
  desired_date?: string;
  /** 建立者帳號（後端寫入，不可修改） */
  created_by?: string;
  /** 建立者當時的暱稱（同上）；當時沒有設定時，後端補上目前的暱稱，仍沒有則為空字串 */
  created_by_name?: string;
  /** 匯入來源標記（由匯入寫入，UI 不顯示、不可修改） */
  source_file?: string;
  imported_at?: string;
  created_at: string;
  updated_at: string;
}

/** 顯示用標題：沒有填標題的需求（匯入、舊資料）以內容第一行代替。 */
export const requirementTitle = (r: Pick<Requirement, 'title' | 'content'>) =>
  r.title?.trim() || r.content?.trim().split('\n')[0] || '（無內容）';

/** 標題以外的內容，供卡片預覽；沒有標題時略過已當成標題的第一行。 */
export const requirementPreview = (r: Pick<Requirement, 'title' | 'content'>) => {
  const content = r.content?.trim() ?? '';
  return r.title?.trim() ? content : content.split('\n').slice(1).join('\n').trim();
};

export interface RequirementStats {
  total: number;
  by_status: Record<string, number>;
  by_priority: Record<string, number>;
  by_software: Record<string, number>;
  recent: Requirement[];
}

/** 需求的提出者只顯示暱稱；沒有設定暱稱時才顯示帳號。暱稱可以重複，辨識身分一律用帳號 */
export const personLabel = (username: string, nickname = '') => nickname || username;

/** 需求卡上的提出者。匯入的需求與加入此欄位前的舊資料沒有記錄是誰，明確寫出來，不留空 */
export const submitterLabel = (r: Pick<Requirement, 'created_by' | 'created_by_name' | 'imported_at'>) =>
  r.created_by ? personLabel(r.created_by, r.created_by_name) : r.imported_at ? 'Excel 匯入' : '未記錄';

export type RequirementInput = Partial<
  Omit<
    Requirement,
    'id' | 'created_at' | 'updated_at' | 'source_file' | 'imported_at' | 'created_by' | 'created_by_name'
  >
>;

export const fetchRequirements = (
  params: { q?: string; status?: string; priority?: string } = {},
  signal?: AbortSignal
) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status) search.set('status', params.status);
  if (params.priority) search.set('priority', params.priority);
  const qs = search.toString();
  return api.get<Requirement[]>(`/api/requirements${qs ? `?${qs}` : ''}`, signal);
};

export const fetchRequirementStats = (signal?: AbortSignal) =>
  api.get<RequirementStats>('/api/requirements/stats', signal);

export const fetchRequirement = (id: string, signal?: AbortSignal) =>
  api.get<Requirement>(`/api/requirements/${encodeURIComponent(id)}`, signal);

/** 提單方式與耗時只供試行統計，放在查詢參數，不混入需求內容 */
export const createRequirement = (data: RequirementInput, trial: { entry: RequirementEntry; seconds: number }) =>
  api.post<Requirement>(`/api/requirements?entry=${trial.entry}&seconds=${trial.seconds}`, data);

/** 負責人名單：開發者選擇（manager+），管理員在後台維護 */
export const fetchRequirementAssignees = (signal?: AbortSignal) =>
  api.get<{ assignees: string[] }>('/api/requirements/assignees', signal).then((r) => r.assignees);

export const changeRequirementAssignees = (change: { add: string } | { remove: string }) =>
  api.patch<{ assignees: string[] }>('/api/requirements/assignees', change).then((r) => r.assignees);

export const updateRequirement = (id: string, data: RequirementInput) =>
  api.patch<Requirement>(`/api/requirements/${id}`, data);

export const deleteRequirement = (id: string) =>
  api.del<void>(`/api/requirements/${id}`);

// ── 試行指標（manager+）─────────────────────────────────────────────

export type RequirementEntry = 'ai' | 'manual';

export interface RequirementTrial {
  entry: RequirementEntry;
  seconds: number;
  /** 是否需要回問提出者；null＝尚未標記 */
  follow_up: boolean | null;
}

export interface RequirementTrialGroup {
  count: number;
  median_seconds: number | null;
  /** 已標記是否需要回問的筆數 */
  reviewed: number;
  follow_up: number;
}

export type RequirementTrialStats =
  Record<RequirementEntry, RequirementTrialGroup> & { target_seconds: number; limit: number };

export const fetchRequirementTrial = (id: string, signal?: AbortSignal) =>
  api.get<{ trial: RequirementTrial | null }>(`/api/requirements/${encodeURIComponent(id)}/trial`, signal);

export const setRequirementFollowUp = (id: string, follow_up: boolean | null) =>
  api.patch<{ trial: RequirementTrial }>(`/api/requirements/${encodeURIComponent(id)}/trial`, { follow_up });

export const fetchRequirementTrialStats = (signal?: AbortSignal) =>
  api.get<RequirementTrialStats>('/api/requirements/trial-stats', signal);

// ── AI 智慧建立 ──────────────────────────────────────────────────────
// 只產生草稿與相似提醒；正式建立仍走 createRequirement。傳出的文字須先經 prepareForAi() 遮罩。

export interface AiConfig {
  enabled: boolean;
  max_input_chars: number;
  /** 本機示範模式：草稿由固定規則整理，不是 AI，文字也不會外送 */
  demo?: boolean;
}

export interface AiAnswer {
  question: string;
  answer: string;
}

export interface AiDraft {
  title: string;
  content: string;
  software: RequirementSoftware | '';
  region: RequirementRegion | '';
  desired_date: string;
  priority: RequirementPriority;
}

export interface AiDraftResponse {
  request_id: string;
  draft: AiDraft;
  questions: { question: string; options: string[] }[];
  /** 急迫性的原文依據；空字串＝原文沒有明示，採系統預設 */
  priority_reason: string;
}

export interface SimilarRequirement {
  id: string;
  title: string;
  software: RequirementSoftware | '';
  status: RequirementStatus;
  /** 0–1 */
  score: number;
  matched_by: 'title' | 'content';
}

export type AiAction = 'generate' | 'refine' | 'regenerate';

export const fetchAiConfig = (signal?: AbortSignal) =>
  api.get<AiConfig>('/api/requirements/ai/config', signal);

export const draftRequirement = (
  data: { action: AiAction; text: string; answers: AiAnswer[] },
  signal?: AbortSignal
) => api.post<AiDraftResponse>('/api/requirements/ai/draft', data, signal);

export const findSimilarRequirements = (
  data: Pick<AiDraft, 'title' | 'content' | 'software'>,
  signal?: AbortSignal
) => api.post<{ items: SimilarRequirement[] }>('/api/requirements/ai/similar', data, signal);

// ── 需求 Excel 匯入（admin）─────────────────────────────────────────
// 只新增、不修改或刪除既有需求。疑似重複的列需明確勾選（include）才會匯入。
// 讀取所有分頁，分頁名稱決定「軟體」；列以「分頁!列號」(ref) 識別。

export interface ImportRow {
  /** 「分頁!列號」，例如 人醫!12 */
  ref: string;
  sheet: string;
  excel_row: number;
  content: string;
  software: RequirementSoftware;
  priority: RequirementPriority;
  status: RequirementStatus;
  submitted_date: string;
  target_version: string;
  dev_id: string;
  /** 軟體的判斷依據：sheet 分頁名稱；其餘只出現在週次表，可在預覽修改 */
  software_from?: 'sheet' | 'text' | 'guess' | 'unknown' | 'manual';
  /** 以下三欄只有週次表會帶入 */
  requester?: string;
  software_version?: string;
  desired_date?: string;
}

export interface ImportWarning {
  ref: string;
  sheet: string;
  excel_row: number;
  field: 'content' | 'status' | 'submitted_date';
  value: string;
  message: string;
}

export interface RequirementImportReport {
  source_file: string;
  existing_total: number;
  rows_total: number;
  skipped_rows: number;
  /** 有匯入資料的分頁與其對應軟體 */
  sheets: { sheet: string; software: RequirementSoftware; rows: number }[];
  new: ImportRow[];
  similar: {
    row: ImportRow;
    reason: 'cross_product' | 'similar';
    existing: { id: string; content: string; status: string; software: string; ref?: string };
    /** 0–1 */
    score: number;
  }[];
  duplicates: { row: ImportRow; existing_id: string; diffs: string[] }[];
  /** 列層級提示：未知進度（→未評估）、日期無法解析、檔案內重複…… */
  warnings: ImportWarning[];
  /** 分頁層級提示：分頁名稱不是已知軟體、找不到表頭……（整頁略過） */
  notes: { sheet: string; message: string; unknown?: boolean; mappable?: boolean; old_week?: boolean; skipped: number }[];
}

export interface RequirementImportResult {
  source_file: string;
  created: number;
  skipped_duplicate: number;
  skipped_similar: number;
  skipped_rows: number;
}

/** rowSoftware：週次表中由管理員選擇軟體的列 {ref: 軟體} */
export const previewRequirementImport = (
  file: File, mapping: Record<string, string>, rowSoftware: Record<string, string> = {}
) => {
  const fd = fileForm(file);
  fd.append('sheet_map', JSON.stringify(mapping));
  fd.append('row_software', JSON.stringify(rowSoftware));
  return sendForm<RequirementImportReport>('POST', '/api/requirements/import/preview', fd);
};

export const commitRequirementImport = (
  file: File, includeRefs: string[], mapping: Record<string, string>, newRefs: string[],
  rowSoftware: Record<string, string> = {}
) => {
  const fd = fileForm(file);
  fd.append('sheet_map', JSON.stringify(mapping));
  fd.append('row_software', JSON.stringify(rowSoftware));
  fd.append('approved', JSON.stringify([...newRefs, ...includeRefs]));
  includeRefs.forEach(ref => fd.append('include_ref', ref));
  return sendForm<RequirementImportResult>('POST', '/api/requirements/import', fd);
};

export interface ArticleListItem {
  search_text?: string;
  product?: string;
  version?: string;
  verified_at?: string;
  slug: string;
  title: string;
  category: string;
  tags: string[];
  related_config_keys: string[];
  snippet: string;
  /** 草稿只有開發者以上看得到 */
  status?: 'draft' | 'published';
  /** 由哪一筆異常回報寫成 */
  source_issue?: string;
  /** 步驟數；Markdown 寫的舊文章為 0 */
  steps?: number;
  /** 列表縮圖的檔名 */
  cover?: string;
}

/** 在網站上編輯的文章結構。image 是 images 裡的檔名；unsure 為 AI 寫的、作者還沒確認。 */
export interface ArticleContent {
  symptoms: string;
  errors: { text: string; image: string; unsure?: boolean }[];
  causes: { text: string; unsure?: boolean }[];
  steps: { title: string; action: string; expected: string; image: string; unsure?: boolean }[];
  /** warning：AI 認為圖片上可能還看得到的資料種類 */
  images: { name: string; caption: string; warning?: string }[];
}

export interface ArticleAttachment {
  name: string;
  size: number;
  size_display: string;
  extension: string;
  is_image: boolean;
}

export interface ArticleFull extends ArticleListItem {
  raw_body: string;
  html_body: string;
  attachments: ArticleAttachment[];
  /** null 為 Markdown 寫的舊文章 */
  content?: ArticleContent | null;
  /** 儲存時帶回，用來發現別人剛改過 */
  revision?: string;
  solved_count?: number;
  solved_by_me?: boolean;
}

export const fetchArticles = (
  params: { q?: string; category?: string; index?: boolean } = {},
  signal?: AbortSignal
) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.index) search.set('index', '1');
  if (params.category && params.category !== '全部') search.set('category', params.category);
  const qs = search.toString();
  return api.get<ArticleListItem[]>(`/api/troubleshooting/articles${qs ? `?${qs}` : ''}`, signal);
};

export const fetchArticle = (slug: string, signal?: AbortSignal) =>
  api.get<ArticleFull>(`/api/troubleshooting/articles/${encodeURIComponent(slug)}`, signal);

/** 文章圖片的路徑。讀取需要登入，不能直接放進 img src，請用 <PrivateImage>。 */
export const articleImagePath = (slug: string, name: string) =>
  `/api/troubleshooting/attachments/${encodeURIComponent(slug)}/${encodeURIComponent(name)}`;

/** 帶登入權杖讀取檔案 */
async function fetchFile(path: string, signal?: AbortSignal): Promise<Blob> {
  const token = auth.getToken();
  const response = await fetch(API_BASE + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!response.ok) {
    handleUnauthorized(response.status, path, !!token);
    throw new ApiError(response.status, '無法讀取檔案');
  }
  return response.blob();
}

export const fetchArticleImage = (path: string, signal?: AbortSignal) => fetchFile(path, signal);

export interface ArticleInput {
  title: string;
  category: string;
  tags: string[];
  related_config_keys: string[];
  product: string;
  version: string;
  verified_at: string;
  source_issue: string;
  status: 'draft' | 'published';
  /** 二擇一：圖文步驟，或 Markdown 內文 */
  content?: ArticleContent;
  body?: string;
  revision?: string;
}

/** 新增（slug 為空字串）或更新文章；新圖片和文章一起送出，其中一項失敗就都不會寫入。 */
export function saveArticle(slug: string, article: ArticleInput, images: { name: string; blob: Blob }[] = []) {
  const form = new FormData();
  form.append('article', JSON.stringify(article));
  images.forEach(({ name, blob }) => form.append('images', blob, name));
  const path = '/api/troubleshooting/articles' + (slug ? '/' + encodeURIComponent(slug) : '');
  return sendForm<{ slug: string; revision: string }>(slug ? 'PUT' : 'POST', path, form);
}

export const deleteArticle = (slug: string) =>
  api.del<void>(`/api/troubleshooting/articles/${encodeURIComponent(slug)}`);

export const markArticleSolved = (slug: string) =>
  api.post<void>(`/api/troubleshooting/articles/${encodeURIComponent(slug)}/solved`);

// ── AI 寫文章草稿 ─────────────────────────────────────────────────────
export interface ArticleAiConfig {
  enabled: boolean;
  max_images?: number;
  max_chars?: number;
  /** 今天還能用幾次 */
  remaining?: number;
  demo?: boolean;
}

/** 每段的來源：作者寫的、圖片上看到的、AI 補的 */
export type ArticleBasis = 'author' | 'image' | 'guess';

/** image 是圖片編號，從 1 開始；0 為沒有 */
export interface ArticleAiDraft {
  title: string;
  category: string;
  symptoms: string;
  errors: { text: string; image: number }[];
  causes: { text: string; basis: ArticleBasis }[];
  steps: { title: string; action: string; expected: string; image: number; basis: ArticleBasis }[];
  captions: string[];
  config_keys: string[];
  tags: string[];
  questions: { question: string; options: string[] }[];
  /** 圖片上可能還看得到的資料 */
  privacy: { image: number; kind: string }[];
  /** 草稿文字裡可能不該公開的資料種類 */
  text_privacy: string[];
}

export const fetchArticleAiConfig = (signal?: AbortSignal) =>
  api.get<ArticleAiConfig>('/api/troubleshooting/ai/config', signal);

/** images 為 JPEG 的 base64 */
export const createArticleAiDraft = (
  data: { problem: string; solution: string; product: string; version: string; images: string[] },
  signal?: AbortSignal
) => api.post<ArticleAiDraft>('/api/troubleshooting/ai/draft', data, signal);

export const fetchArticleAttachments = (slug: string, signal?: AbortSignal) =>
  api.get<ArticleAttachment[]>(
    `/api/troubleshooting/articles/${encodeURIComponent(slug)}/attachments`,
    signal
  );

/** 後端一次收一個檔（欄位名 file）；多選時由呼叫端逐一上傳。 */
export async function uploadArticleAttachment(
  slug: string,
  file: File
): Promise<{ filename: string }> {
  return sendForm<{ filename: string }>(
    'POST',
    `/api/troubleshooting/articles/${encodeURIComponent(slug)}/attachments`,
    fileForm(file)
  );
}

export const deleteArticleAttachment = (slug: string, filename: string) =>
  api.del<void>(
    `/api/troubleshooting/articles/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(filename)}`
  );

/** 版本變更條目，依種類分組（後端由 ### 分區解析）。 */
export interface ReleaseNotes {
  new: string[];
  improve: string[];
  fix: string[];
}

export type IssueLink = Pick<Issue, 'id' | 'title' | 'status'>;
export const fetchRequirementIssues = (id: string, signal?: AbortSignal) =>
  api.get<IssueLink[]>(`/api/issues?summary=1&requirement_id=${encodeURIComponent(id)}`, signal);

/** 更新紀錄一個版本的下載連結；上限與後端 release_downloads.py 一致 */
export interface DownloadLink {
  name: string;
  url: string;
}
export const MAX_DOWNLOADS = 8;
export const MAX_DOWNLOAD_NAME = 30;

export interface ReleaseVersionListItem {
  issues?: IssueLink[];
  links_unavailable?: boolean;
  downloads?: DownloadLink[];
  downloads_unavailable?: boolean;
  version: string;
  slug: string;
  date: string;
  summary: string;
  /** 時間軸用；舊版後端可能沒有，故為選填。 */
  notes?: ReleaseNotes;
}

export interface ReleaseVersionFull extends ReleaseVersionListItem {
  html_body: string;
}

export const fetchVersions = (signal?: AbortSignal, links = false) =>
  api.get<ReleaseVersionListItem[]>(links ? '/api/release-notes?links=1' : '/api/release-notes', signal);

export const fetchVersion = (slug: string, signal?: AbortSignal) =>
  api.get<ReleaseVersionFull>(`/api/release-notes/${slug}`, signal);

/** 取代一個版本的全部下載連結；base 是編輯前看到的連結，已被別人改過時後端回 409 */
export const saveReleaseDownloads = (slug: string, links: DownloadLink[], base: DownloadLink[]) =>
  api.put<{ downloads: DownloadLink[] }>(`/api/release-notes/${encodeURIComponent(slug)}/downloads`, { links, base });

// ── 客服小幫手 ───────────────────────────────────────────────────────
// VITE_ASSISTANT_API 未設定時，頁面改用知識庫比對的示範回覆（設計稿的「示範模式」）。

export const ASSISTANT_ENDPOINT: string =
  (import.meta.env.VITE_ASSISTANT_API as string | undefined)?.trim() ?? '';

export const assistantConfigured = ASSISTANT_ENDPOINT.length > 0;

export interface AssistantRef {
  id: string;
  title: string;
}

export interface AssistantAnswer {
  answer: string;
  refs?: AssistantRef[];
  keys?: string[];
}

export type AssistantTurn = { role: 'user' | 'assistant'; content: string };

export async function askAssistantApi(
  question: string,
  history: AssistantTurn[]
): Promise<AssistantAnswer> {
  // 相對路徑 = 自家後端，沿用 request() 以帶上 Bearer token 與共用錯誤處理
  if (ASSISTANT_ENDPOINT.startsWith('/')) {
    return api.post<AssistantAnswer>(ASSISTANT_ENDPOINT, { question, history });
  }
  // 絕對網址 = 外部服務，直接 fetch（不可套用 API_BASE）
  const res = await fetch(ASSISTANT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  });
  if (!res.ok) throw new ApiError(res.status, `客服小幫手回覆失敗（HTTP ${res.status}）`);
  return (await res.json()) as AssistantAnswer;
}

// 更新紀錄編輯（admin only）：整份 Markdown 讀取與覆寫。
export const fetchReleaseNoteRaw = (signal?: AbortSignal) =>
  api.get<{ content: string; revision: string }>('/api/release-notes/raw', signal);

export const previewReleaseNote = (content: string, revision: string) =>
  api.post<{diff: string}>('/api/release-notes/preview', {content, revision});

export const saveReleaseNote = (content: string, revision: string) =>
  api.put<{ ok: true; revision: string }>('/api/release-notes', { content, revision });

export interface UserInfo {
  username: string;
  role: Role;
  nickname?: string;
}

export const fetchUsers = (signal?: AbortSignal) =>
  api.get<UserInfo[]>('/api/users', signal);

export const createUser = (username: string, password: string, role: Role = 'user') =>
  api.post<UserInfo>('/api/users', { username, password, role });

export const deleteUser = (username: string) =>
  api.del<void>(`/api/users/${encodeURIComponent(username)}`);

export const resetUserPassword = (username: string, new_password: string) =>
  api.post<{ ok: true }>(`/api/users/${encodeURIComponent(username)}/password`, {
    new_password,
  });

// ── 登入紀錄與 AI 權限（admin）──────────────────────────────────────

export interface LoginEvent {
  /** 失敗紀錄中，帳號不存在時為空字串 */
  username: string;
  /** 無法判斷時為空字串 */
  ip: string;
  at: string;
  /** 只有失敗紀錄有：true＝次數過多被擋下，false＝帳號或密碼錯誤 */
  blocked?: boolean;
}

/** 由新到舊一頁；before 傳上一頁最後一筆的時間 */
export const fetchLogins = (failed: boolean, before = '', signal?: AbortSignal) =>
  api.get<{ items: LoginEvent[]; more: boolean; retention_days: number }>(
    `/api/users/logins${failed ? '/failed' : ''}${before ? `?before=${encodeURIComponent(before)}` : ''}`, signal);

export interface AiAccess {
  /** AI 目前是否啟用；未啟用時仍可先設定權限 */
  available: boolean;
  /** user 是沒有另外設定時，每個帳號每天的次數 */
  limits: { user: number; site: number } | null;
  /** 每個帳號每天最多能設到幾次 */
  max_daily_limit: number;
  site_used: number;
  users: { username: string; role: Role; allowed: boolean; daily_limit: number; used: number }[];
}

export const fetchAiAccess = (signal?: AbortSignal) => api.get<AiAccess>('/api/users/ai', signal);

/** 只送出要改的欄位，其他設定不變 */
export type AiAccessChange = { allowed?: boolean; daily_limit?: number };

export const setAiAccess = (username: string, change: AiAccessChange) =>
  api.patch<{ username: string } & AiAccessChange>(`/api/users/${encodeURIComponent(username)}/ai`, change);

// ── 帳號申請 ─────────────────────────────────────────────────────────

export interface AccountRequest {
  id: string;
  /** 核准後成為這個帳號的暱稱 */
  name: string;
  username: string;
  /** 申請人是否已自己設定密碼；改版前的申請沒有，核准時由管理員設定 */
  has_password?: boolean;
  // 以下只有改版前的申請才有
  email?: string;
  dept?: string;
  title?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string;
  reviewed_by: string;
}

export interface RegisterInput {
  name: string;
  username: string;
  password: string;
}

/** 公開端點（未登入可用）。帳號已存在或已有待審申請時後端回 202，不透露帳號是否存在。 */
export const registerAccount = (data: RegisterInput) =>
  api.post<{ ok: true; id?: string }>('/api/auth/register', data);

export const fetchAccountRequests = (status = '', signal?: AbortSignal) =>
  api.get<AccountRequest[]>(
    `/api/users/requests${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    signal
  );

/** password 只用於改版前沒有設定密碼的申請；其他申請沿用申請人自己的密碼 */
export const approveAccountRequest = (id: string, role: Role, password = '') =>
  api.post<UserInfo>(`/api/users/requests/${encodeURIComponent(id)}/approve`, { password, role });

export const rejectAccountRequest = (id: string) =>
  api.post<{ ok: true }>(`/api/users/requests/${encodeURIComponent(id)}/reject`, {});

export const setUserRole = (username: string, role: Role) =>
  api.patch<UserInfo>(`/api/users/${encodeURIComponent(username)}/role`, { role });
