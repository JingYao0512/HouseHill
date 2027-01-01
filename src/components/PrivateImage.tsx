import { useEffect, useMemo, useRef } from 'react';
import { fetchArticleImage, articleImagePath } from '../api';
import { useApi } from '../hooks/useApi';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { safeHTML } from '../sanitize';

/** 文章圖片要登入才能讀，因此先帶權杖下載，再以瀏覽器內的網址顯示。 */
export function PrivateImage({ slug, name, alt, className }: {
  slug: string;
  name: string;
  alt: string;
  className?: string;
}) {
  const { data, error } = useApi((signal) => fetchArticleImage(articleImagePath(slug, name), signal), [slug, name]);
  const url = useObjectUrl(data);
  if (error) return <span className="ts-noimage">圖片載入失敗</span>;
  return url ? <img src={url} alt={alt} className={className} /> : <span className="ts-noimage" aria-hidden="true" />;
}

const PICTURE = /^(?:https?:\/\/[^/]+)?(\/api\/troubleshooting\/attachments\/.+)$/;

/** Markdown 寫的舊文章。內文裡的文章圖片一樣改成帶權杖下載。 */
export function ArticleHtml({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const clean = useMemo(() => {
    const page = new DOMParser().parseFromString(safeHTML(html), 'text/html');
    page.querySelectorAll('img').forEach((img) => {
      const path = PICTURE.exec(img.getAttribute('src') ?? '')?.[1];
      if (!path) return;
      img.removeAttribute('src'); // 沒有權杖的請求只會失敗
      img.dataset.path = path;
    });
    return page.body.innerHTML;
  }, [html]);

  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    box.current!.querySelectorAll<HTMLImageElement>('img[data-path]').forEach((img) => {
      fetchArticleImage(img.dataset.path!, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        urls.push(URL.createObjectURL(blob));
        img.src = urls[urls.length - 1];
      }).catch(() => {
        if (!controller.signal.aborted) img.alt = `圖片載入失敗　${img.alt}`;
      });
    });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [clean]);

  return <div ref={box} className="ts-article-body text-[14.5px]" dangerouslySetInnerHTML={{ __html: clean }} />;
}
