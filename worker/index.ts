/**
 * Cloudflare Worker：把 /api/* 轉給 App Engine 後端，其餘由 dist/ 的靜態檔案回應。
 *
 * 使用者的瀏覽器只需要連到前端網址，因此公司防火牆擋住 appspot.com 時仍可使用。
 * 這裡不判斷權限、不改內容、不留存回應；登入與權限一律由後端處理。
 * GitHub Pages 沒有這支程式，前端在那裡仍直接連後端。
 */

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** 後端網址，設定在 wrangler.jsonc */
  BACKEND_URL: string;
  /** 與後端相同的密鑰，設定在 Cloudflare 後台。沒有它，後端不會採信轉送過去的使用者 IP */
  HOUSEHILL_RELAY_KEY?: string;
}

// 只轉送後端用得到的標頭；使用者自己帶的 X-HouseHill-*、Cookie 等一律不送
const FORWARDED = [
  'accept', 'authorization', 'content-type', 'user-agent', 'origin',
  'access-control-request-method', 'access-control-request-headers',
  'if-none-match', 'if-modified-since', 'range',
];

const failure = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !local) return failure(403, '請改用 https:// 開啟網站。');
    // 分支預覽（<版本>-househill.<帳號>.workers.dev）不連正式資料
    if (url.hostname.endsWith('.workers.dev') && !url.hostname.startsWith('househill.')) {
      return failure(403, '預覽網址不能讀取正式資料。');
    }

    const headers = new Headers();
    for (const name of FORWARDED) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    const key = env.HOUSEHILL_RELAY_KEY?.trim();
    const ip = request.headers.get('CF-Connecting-IP');
    if (key && ip) {
      headers.set('X-HouseHill-Relay-Key', key);
      headers.set('X-HouseHill-Client-IP', ip);
    }

    try {
      return await fetch(new URL(url.pathname + url.search, env.BACKEND_URL), {
        method: request.method,
        headers,
        body: request.body,
        redirect: 'manual',
        // 回應依登入者而不同，絕不能放進 Cloudflare 的共用快取
        cache: 'no-store',
      });
    } catch {
      return failure(502, '暫時連不到伺服器，請稍後再試。');
    }
  },
};
