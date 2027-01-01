import { useEffect, useState } from 'react';

/** 瀏覽器內的圖片網址；換圖或元件消失時釋放。還沒有圖片時為空字串。 */
export function useObjectUrl(blob: Blob | null | undefined): string {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) return setUrl('');
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
