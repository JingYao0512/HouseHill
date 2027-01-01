import { useRef, useState, type PointerEvent } from 'react';
import { pointRadius, renderPicture, type Mark } from '../articleImage';
import { useObjectUrl } from '../hooks/useObjectUrl';
import Dialog, { DialogButton } from './Dialog';

const TOOLS = { mask: '遮住', point: '標重點' } as const;
/** 太小的拖曳視為誤觸 */
const MIN_SIZE = 0.006;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** 在圖上塗黑個資、標出重點。按下「檢查好了」才輸出新的圖片。 */
export default function ImageMasker({ title, original, marks: initial, onDone, onClose }: {
  title: string;
  original: Blob;
  marks: Mark[];
  onDone: (output: Blob, marks: Mark[]) => void;
  onClose: () => void;
}) {
  const url = useObjectUrl(original);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [tool, setTool] = useState<keyof typeof TOOLS>('mask');
  const [marks, setMarks] = useState(initial);
  const [draft, setDraft] = useState<Extract<Mark, { type: 'mask' }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = useRef<{ x: number; y: number } | null>(null);

  const at = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  };
  const between = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    type: 'mask' as const,
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
  });

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      onDone(await renderPicture(original, marks), marks);
    } catch (e) {
      setError((e as Error).message || '圖片處理失敗，請重試。');
      setBusy(false);
    }
  };

  const { width, height } = size;
  const radius = pointRadius(width, height);
  let number = 0;
  return (
    <Dialog wide title={title} onClose={onClose} footer={
      <>
        <span className="mr-auto text-xs text-text-sec">塗黑後才會上傳，原圖不會離開你的電腦。</span>
        <DialogButton onClick={onClose}>取消</DialogButton>
        <DialogButton kind="primary" busy={busy || !width} onClick={finish}>{busy ? '處理中…' : '這張檢查好了'}</DialogButton>
      </>
    }>
      <p className="m-0 text-[13px] text-text-sec">
        在圖上拖曳就能塗黑。請遮住：<strong className="text-text">病患姓名與病歷號、醫院名稱、IP、AE Title</strong>。
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="工具">
        {(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((key) => (
          <button key={key} type="button" className="ts-tool" aria-pressed={tool === key} onClick={() => setTool(key)}>
            {TOOLS[key]}
          </button>
        ))}
        <button type="button" className="ts-tool" disabled={!marks.length} onClick={() => setMarks((all) => all.slice(0, -1))}>
          復原
        </button>
      </div>
      {error && <p role="alert" className="m-0 text-[13px] text-red">{error}</p>}
      <div className="ts-canvas">
        {url && <img src={url} alt="要檢查的圖片" draggable={false}
          onLoad={(e) => setSize({ width: e.currentTarget.naturalWidth || 1, height: e.currentTarget.naturalHeight || 1 })} />}
        {width > 0 && (
          <svg viewBox={`0 0 ${width} ${height}`} data-testid="mask-area"
            onPointerDown={(e) => {
              if (e.button) return;
              e.preventDefault();
              const point = at(e);
              if (tool === 'point') return setMarks((all) => [...all, { type: 'point', ...point }]);
              e.currentTarget.setPointerCapture?.(e.pointerId);
              start.current = point;
            }}
            onPointerMove={(e) => { if (start.current) setDraft(between(start.current, at(e))); }}
            onPointerUp={(e) => {
              if (!start.current) return;
              const box = between(start.current, at(e));
              start.current = null;
              setDraft(null);
              if (box.w > MIN_SIZE && box.h > MIN_SIZE) setMarks((all) => [...all, box]);
            }}
            onPointerCancel={() => { start.current = null; setDraft(null); }}
          >
            {[...marks, ...(draft ? [draft] : [])].map((mark, i) => mark.type === 'mask'
              ? <rect key={i} x={mark.x * width} y={mark.y * height} width={mark.w * width} height={mark.h * height}
                  opacity={mark === draft ? 0.75 : 1} />
              : null)}
            {marks.map((mark, i) => mark.type === 'point' && (
              <g key={i} transform={`translate(${mark.x * width} ${mark.y * height})`}>
                <circle r={radius} fill="#e5293e" stroke="#fff" strokeWidth={radius * 0.2} />
                <text textAnchor="middle" dominantBaseline="central" fill="#fff" fontWeight="700" fontSize={radius * 1.2}>{++number}</text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </Dialog>
  );
}
