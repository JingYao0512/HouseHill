import type { ReactNode } from 'react';
import { hrefFor, navigate } from '../hooks/useHashRoute';
import { ConfigIcon } from './ConfigIcon';

/** 文章頁與編輯頁的標題列；樣式沿用設定指引的下層頁面。 */
export function ArticleHeader({ name, note, icon, color, children }: {
  name: string;
  note: string;
  icon: string;
  color: string;
  children?: ReactNode;
}) {
  return (
    <div className="cfg-level" data-cat={color}>
      <div className="cfg-frame">
        <nav aria-label="目前位置">
          <ol className="cfg-crumb">
            <li>
              <a href={hrefFor('troubleshooting')} onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                navigate('troubleshooting');
              }}>故障排除</a>
            </li>
            <li><span aria-current="page">{name}</span></li>
          </ol>
        </nav>
        <div className="cfg-head">
          <ConfigIcon name={icon} color={color} />
          <div className="cfg-title">
            <h1>{name}</h1>
            <p>{note}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
