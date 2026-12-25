/**
 * requirementPrivacy.ts — 送給 AI 前，先在瀏覽器遮罩電話、電子郵件與客戶名稱。
 *
 * 規則必須與後端 backend/ai_privacy.py 一致（後端會再檢查一次），共用案例在 tests/privacy-cases.json。
 * 自動偵測無法保證辨識所有個資，因此畫面一定要讓使用者看到實際傳送的文字。
 * 為了相容舊版 Safari，正規表示式不使用 lookbehind。
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
// 分隔符號接受連字號、空白與句點；手機號碼不限定分段方式（0912-345-678、09-1234-5678 都算）
const PHONES = [
  /(^|[^0-9+])(\+[0-9]{1,3}[-. ]?\(?[0-9]{1,4}\)?(?:[-. ]?[0-9]{2,4}){2,4})(?![0-9])/g,
  /(^|[^0-9])(09(?:[-. ]?[0-9]){8})(?![0-9])/g,
  /(^|[^0-9])(\(?0[2-8][0-9]{0,2}\)?[-. ]?[0-9]{3,4}[-. ]?[0-9]{3,4})(?![0-9])/g,
];
/** 看不見的字元可以把號碼切開來躲過檢查，送出前一律移除；後端若還看到就會拒絕 */
const ZERO_WIDTH = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
const NAME_LABEL = /((?:客戶|醫院|診所|公司|單位)名稱 ?[:=] ?)([^\s,。;、[\]]{2,40})/g;
const ORG_ZH =
  /([A-Za-z0-9&\u4e00-\u9fff]{1,12}?)(動物醫院|獸醫院|醫學中心|醫療中心|醫院|診所|衛生所|榮總|股份有限公司|有限公司|公司|大學|集團)/g;
const ORG_STOP = /^.*[的在是有和與及或由向給讓被從到對為於跟請某各該這那每個家些間位所戶映望要用]/;
const ORG_GENERIC =
  /^(?:動物|人醫|獸醫|大型|中型|小型|大|小|本|貴|我們|你們|他們|其他|其它|多|合作|裝機|私人|公立|一般|教學|區域|地區|提供|通知|原廠|台灣|臺灣|日本|韓國|印度|泰國|越南|美國|歐洲|亞洲|東亞|美洲|中東|Vet|Human|HCR|Viewer)/i;
const ORG_EN =
  /((?:[A-Z][A-Za-z.&'-]* ){1,4})(Hospital|Clinic|Medical Center|University|Inc|Ltd|Corp)(?![A-Za-z])/g;
const ORG_EN_GENERIC =
  /^(?:The|A|An|Vet|Veterinary|Animal|Human|HCR|Viewer|Taiwan|Our|Any|Each|General) /;

const BLOCKED: [string, RegExp][] = [
  [
    '金鑰或密碼',
    /AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|gh[pousr]_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[0-9A-Za-z-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[0-9A-Za-z_-]{8,}\.eyJ[0-9A-Za-z_-]{8,}/,
  ],
  [
    '金鑰或密碼',
    /(?:password|passwd|pwd|api[ _-]?key|secret|token|密碼|金鑰|憑證) ?(?:[:=]|是|為) ?[!-~]{4,}/i,
  ],
  ['金鑰或密碼', /(?:password|passwd|pwd|密碼) +(?=[!-~]*[0-9])(?=[!-~]*[A-Za-z])[!-~]{6,}/i],
  ['金鑰或密碼', /(?=[0-9A-Za-z_-]*[0-9])(?=[0-9A-Za-z_-]*[A-Za-z])[0-9A-Za-z_-]{32,}/],
  ['信用卡號', /(?:^|[^0-9])(?:(?:[0-9]{4}[- ]){3}[0-9]{1,4}|[0-9]{4}[- ][0-9]{6}[- ][0-9]{5})(?![0-9])/],
  [
    '病歷號碼',
    /(?:(?:病歷|病例|就診|檢查)(?:號碼|編號|號)|patient ?id|chart ?(?:no|number)|mrn)[ :=#.是為-]{0,4}[A-Za-z]{0,4}-?[0-9]{3,}/i,
  ],
  ['病歷號碼', /(?:病歷|病例)[ :=#.是為-]{0,4}[A-Za-z]{0,4}-?[0-9]{5,}/i],
  ['病患資料', /(?:病患|病人|患者|飼主|patient)(?:姓名| ?name)? ?[:=] ?[^\s,。;、]{2,}/i],
  ['身分證字號', /(?:^|[^A-Za-z0-9])[A-Za-z][1289A-Da-d][0-9]{8}(?![0-9])/],
];
const LONG_NUMBER = /[0-9]{7,}/g;

/** 規則的耗時隨長度平方增加；遠超過可傳送長度的文字（例如誤貼整份檔案）不逐條檢查，直接擋下。 */
const MAX_CHECKED = 5000;

/** 全形英數與標點轉半形；一對一替換，位置不變，因此可用結果的位置回頭切原文。 */
const toHalfWidth = (text: string) =>
  text
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ');

function isCompactDate(digits: string): boolean {
  if (digits.length !== 8) return false;
  const [y, m, d] = [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function stripRepeatedly(text: string, pattern: RegExp): string {
  for (;;) {
    const shorter = text.replace(pattern, '');
    if (shorter === text) return text;
    text = shorter;
  }
}

/** locate 回傳要遮罩的範圍（相對於整段文字），回 null 表示這個比對不算。 */
function replaceMatches(
  text: string,
  pattern: RegExp,
  token: string,
  locate: (m: RegExpExecArray) => [number, number] | null,
  found?: string[]
): string {
  const half = toHalfWidth(text);
  let out = '';
  let last = 0;
  pattern.lastIndex = 0;
  for (let m = pattern.exec(half); m; m = pattern.exec(half)) {
    const range = locate(m);
    if (!range) continue;
    out += text.slice(last, range[0]) + token;
    found?.push(text.slice(...range).trim());
    last = range[1];
  }
  return out + text.slice(last);
}

export interface PreparedText {
  /** 遮罩後、實際會傳送的文字 */
  text: string;
  /** 被遮罩的客戶名稱；只留在瀏覽器，供使用者帶入「需求來源」 */
  names: string[];
  /** 無法安全遮罩的內容類別；有值就不能傳送 */
  blocked: string;
}

export function prepareForAi(raw: string): PreparedText {
  if (raw.length > MAX_CHECKED) return { text: raw, names: [], blocked: '過長的文字' };
  raw = raw.replace(ZERO_WIDTH, '');
  const names: string[] = [];
  const half = toHalfWidth(raw);
  let blocked = BLOCKED.find(([, pattern]) => pattern.test(half))?.[0] ?? '';

  let text = replaceMatches(raw, EMAIL, '[電子郵件]', (m) => [m.index, m.index + m[0].length]);
  for (const phone of PHONES) {
    text = replaceMatches(text, phone, '[電話]', (m) => [m.index + m[1].length, m.index + m[0].length]);
  }
  text = replaceMatches(
    text, NAME_LABEL, '[客戶]', (m) => [m.index + m[1].length, m.index + m[0].length], names
  );
  text = replaceMatches(text, ORG_ZH, '[客戶]', (m) => {
    const name = stripRepeatedly(m[1].replace(ORG_STOP, ''), ORG_GENERIC);
    return name ? [m.index + m[1].length - name.length, m.index + m[0].length] : null;
  }, names);
  text = replaceMatches(text, ORG_EN, '[客戶]', (m) => {
    const name = stripRepeatedly(m[1], ORG_EN_GENERIC);
    return name.trim() ? [m.index + m[1].length - name.length, m.index + m[0].length] : null;
  }, names);

  if (!blocked && (toHalfWidth(text).match(LONG_NUMBER) ?? []).some((n) => !isCompactDate(n))) {
    blocked = '長串號碼';
  }
  return { text, names: [...new Set(names)], blocked };
}
