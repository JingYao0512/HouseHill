/**
 * articleImage.ts — 在瀏覽器遮住圖片上的個資。
 *
 * 遮住的部分直接畫成黑色像素，再縮小並重新編碼成 JPEG，因此原圖、被遮住的內容與
 * 拍照時間地點等附帶資訊都不會離開使用者的電腦。
 */

/** 位置與大小都是圖片寬高的比例（0～1），畫面縮放不影響結果。 */
export type Mark =
  | { type: 'mask'; x: number; y: number; w: number; h: number }
  | { type: 'point'; x: number; y: number };

const MAX_EDGE = 1600;
const MAX_ORIGINAL = 30 * 1024 * 1024;
/** 後端給 AI 的單張上限；文章圖片也用同一個大小 */
const MAX_BYTES = 1024 * 1024;

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 確認是能開啟的圖片；不能用時丟出可直接顯示的錯誤。 */
export async function checkPicture(file: Blob & { name?: string }): Promise<void> {
  const name = file.name ? `「${file.name}」` : '這張圖片';
  if (file.size > MAX_ORIGINAL) throw new Error(`${name}超過 30 MB，請先縮小。`);
  try {
    await decode(file);
  } catch {
    throw new Error(`無法開啟${name}，請改用 PNG 或 JPG 截圖。`);
  }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('圖片處理失敗，請重試。'))), 'image/jpeg', quality));

/** 把遮住與標號畫進圖片，輸出新的 JPEG。 */
export async function renderPicture(original: Blob, marks: Mark[]): Promise<Blob> {
  const image = await decode(original);
  let scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  for (let quality = 0.86; ; quality -= 0.14) {
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext('2d')!;
    draw.fillStyle = '#fff'; // JPEG 沒有透明
    draw.fillRect(0, 0, width, height);
    draw.drawImage(image, 0, 0, width, height);
    draw.fillStyle = '#000';
    for (const mark of marks) {
      if (mark.type !== 'mask') continue;
      // 往外取整數，邊緣不會留下半透明的像素
      const left = Math.floor(mark.x * width), top = Math.floor(mark.y * height);
      draw.fillRect(left, top, Math.ceil((mark.x + mark.w) * width) - left, Math.ceil((mark.y + mark.h) * height) - top);
    }
    const radius = pointRadius(width, height);
    draw.textAlign = 'center';
    draw.textBaseline = 'middle';
    draw.font = `700 ${radius * 1.2}px Arial, sans-serif`;
    draw.lineWidth = radius * 0.2;
    draw.strokeStyle = '#fff';
    marks.filter((mark) => mark.type === 'point').forEach((mark, index) => {
      draw.beginPath();
      draw.arc(mark.x * width, mark.y * height, radius, 0, Math.PI * 2);
      draw.fillStyle = '#e5293e';
      draw.fill();
      draw.stroke();
      draw.fillStyle = '#fff';
      draw.fillText(String(index + 1), mark.x * width, mark.y * height);
    });
    const blob = await toJpeg(canvas, quality);
    if (blob.size <= MAX_BYTES) return blob;
    if (quality < 0.5) {
      quality = 0.86 + 0.14;
      scale *= 0.7;
    }
  }
}

export const pointRadius = (width: number, height: number) => Math.max(12, Math.max(width, height) / 42);

export const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('無法讀取圖片，請重新加入。'));
    reader.readAsDataURL(blob);
  });
