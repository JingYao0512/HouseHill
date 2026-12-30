import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import world from '../worldMap.json';
import { priStyle, regionLabel, regionOf, reqmtStatusOf, softwareOf, softwareStyle, type Priority, type Region } from '../tokens';
import { requirementTitle, type Requirement } from '../api';
import { isActive, isOverdue, todayStr } from './RequirementSchedule';
import { PRIORITY_ORDER, REGION_ORDER, SOFTWARE_ORDER, STATUS_ORDER } from './RequirementFields';
import './RequirementOverview.css';

// 需求總覽：各區域有幾項需求。地圖格子由 scripts/build_world_map.py 產生，不連外部地圖服務。

/** 未完成＝未評估與進行中；全部＝再加上已完成、停止與無法執行 */
export type OverviewScope = 'active' | 'all';
type Place = Region | 'unset';

const placeName = (place: Place) => (place === 'unset' ? '未指定' : regionLabel[place]);
const inPlace = (r: Requirement, place: Place) => (place === 'unset' ? !regionOf(r.region) : r.region === place);

export function ScopeToggle({ scope, onScope }: { scope: OverviewScope; onScope: (scope: OverviewScope) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="計算範圍">
      {([['active', '未完成'], ['all', '含已完成與停止']] as const).map(([value, label]) => (
        <button key={value} aria-pressed={scope === value} onClick={() => onScope(value)}
          className="rounded px-2.5 py-1 text-xs font-semibold whitespace-nowrap aria-pressed:bg-white aria-pressed:text-accent">
          {label}
        </button>
      ))}
    </div>
  );
}

// ── 顏色分級 ─────────────────────────────────────────────────────────

/** 每一級涵蓋幾項。分四級，最多的區域一定落在最深的一級；十項以上取 5 的倍數，圖例比較好讀 */
export function levelStep(max: number) {
  const step = Math.max(1, Math.floor((max - 1) / 3));
  return step < 10 ? step : step - (step % 5);
}
export const levelOf = (count: number, step: number) => Math.min(4, Math.ceil(count / step));

const levelLabel = (level: number, step: number) => {
  if (level === 0) return '0';
  const from = (level - 1) * step + 1;
  if (level === 4) return `${from} 以上`;
  return step === 1 ? String(from) : `${from}–${level * step}`;
};

// ── 地圖 ─────────────────────────────────────────────────────────────

type Size = keyof typeof world;
type Point = readonly [number, number];
interface WorldMap {
  radius: number;
  box: [number, number, number, number];
  anchors: Record<Region, [number, number]>;
  cells: Record<Region | 'none', number[][]>;
}
const MAPS = world as unknown as Record<Size, WorldMap>;

/** 標籤中心（地圖座標）。放在空曠處，用線連到區域；歐洲與美洲夠大，直接放在上面 */
const PINS: Record<Size, Record<Region, Point>> = {
  desktop: {
    taiwan: [492, 209], 'east-asia': [372, 78], asia: [474, 290], india: [285, 300],
    'middle-east': [92, 212], europe: [140, 86], americas: [722, 132],
  },
  mobile: {
    taiwan: [506, 204], 'east-asia': [372, 66], asia: [492, 312], india: [262, 342],
    'middle-east': [92, 224], europe: [118, 82], americas: [684, 128],
  },
};
const LINKED: Region[] = ['taiwan', 'east-asia', 'asia', 'india', 'middle-east'];
/** 由遠到近畫：南邊的格子墊高時會蓋住北邊的邊緣 */
const DRAW_ORDER: Region[] = ['europe', 'americas', 'east-asia', 'middle-east', 'asia', 'india', 'taiwan'];
const TAIWAN_SCALE = 2.1;

/** 一個區域所有六角格的路徑；fill 是每格佔滿的比例 */
function hexPath({ radius, cells }: WorldMap, place: Region | 'none', fill: number) {
  const dx = radius * Math.sqrt(3);
  const r = radius * fill;
  const [w, h, side] = [(r * Math.sqrt(3)) / 2, r / 2, r].map((n) => n.toFixed(1));
  let path = '';
  for (const [row, ...runs] of cells[place]) {
    for (let i = 0; i < runs.length; i += 2) {
      for (let col = runs[i]; col < runs[i] + runs[i + 1]; col++) {
        const x = col * dx + ((row % 2) * dx) / 2;
        const y = row * radius * 1.5 - r;
        path += `M${x.toFixed(1)} ${y.toFixed(1)}l${w} ${h}v${side}l-${w} ${h}l-${w} -${h}v-${side}z`;
      }
    }
  }
  return path;
}

const lift = (level: number) => 3 + level * 2.6;

/** 墊高的一塊地：底層重複疊出側面，最上面是一格一格的六角形 */
function Slab({ place, level }: { place: Region | 'none'; level: number }) {
  const height = lift(level);
  const sides = Array.from({ length: Math.ceil(height / 2) }, (_, i) => i * -2);
  return (
    <>
      <g className="rmap-side">{sides.map((y) => <use key={y} href={`#rmap-${place}-base`} y={y} />)}</g>
      <g className="rmap-up">
        <g transform={`translate(0 ${-height})`}>
          <use className="rmap-gap" href={`#rmap-${place}-base`} />
          <use className="rmap-top" href={`#rmap-${place}-top`} />
        </g>
      </g>
    </>
  );
}

function RegionMap({ counts, step, selected, onPick, size }: {
  counts: Record<Region, number>;
  step: number;
  selected: Region | null;
  onPick: (region: Region) => void;
  size: Size;
}) {
  const map = MAPS[size];
  const [left, top, right, bottom] = map.box;
  // 上方多留一點，墊高的格子才不會被切掉
  const view = { x: left - 4, y: top - 14, w: right - left + 8, h: bottom - top + 22 };
  const [hot, setHot] = useState<Region | null>(null);
  const shapes = useMemo(
    () => (Object.keys(map.cells) as (Region | 'none')[]).map((place) => (
      <g key={place}>
        <path id={`rmap-${place}-base`} d={hexPath(map, place, 1.06)} />
        <path id={`rmap-${place}-top`} d={hexPath(map, place, 0.84)} />
      </g>
    )),
    [map]
  );
  const [tx, ty] = map.anchors.taiwan;
  const level = (region: Region) => levelOf(counts[region], step);
  // 進場時由臺灣往外浮起
  const delay = (region: Region) =>
    ({ '--d': `${(Math.hypot(map.anchors[region][0] - tx, map.anchors[region][1] - ty) / 650).toFixed(2)}s` }) as CSSProperties;
  const hover = (region: Region) => ({
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType !== 'touch') setHot(region); },
    onPointerLeave: () => setHot(null),
  });

  return (
    <div className={`rmap-sea${selected ? ' rmap-dim' : ''}`}>
      <Whale />
      <Boat />
      <svg className="rmap-world" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} aria-hidden="true">
        <defs>{shapes}</defs>
        <g data-level="none"><Slab place="none" level={0} /></g>
        {DRAW_ORDER.map((region) => (
          <g key={region} className="rmap-region" data-level={level(region)} data-on={region === selected || undefined}
            data-hot={region === hot || undefined} style={delay(region)} onClick={() => onPick(region)} {...hover(region)}>
            {region === 'taiwan' ? (
              <g transform={`translate(${tx} ${ty}) scale(${TAIWAN_SCALE}) translate(${-tx} ${-ty})`}>
                <Slab place={region} level={level(region)} />
              </g>
            ) : <Slab place={region} level={level(region)} />}
          </g>
        ))}
        {LINKED.map((region) => {
          const [x, y] = map.anchors[region];
          const end = y - lift(level(region));
          return (
            <g key={region} className="rmap-link" style={delay(region)}>
              <path d={`M${PINS[size][region].join(' ')}L${x} ${end}`} />
              <circle cx={x} cy={end} r="3.6" />
            </g>
          );
        })}
      </svg>
      {REGION_ORDER.map((region) => (
        <button key={region} className="rmap-pin" data-level={level(region)} data-hot={region === hot || undefined}
          aria-pressed={region === selected} aria-label={`${regionLabel[region]}，${counts[region]} 項`}
          onClick={() => onPick(region)} {...hover(region)}
          style={{
            ...delay(region),
            left: `${((PINS[size][region][0] - view.x) / view.w) * 100}%`,
            top: `${((PINS[size][region][1] - view.y) / view.h) * 100}%`,
          }}>
          {regionLabel[region]}<b>{counts[region]}</b>
        </button>
      ))}
    </div>
  );
}

// ── 總覽 ─────────────────────────────────────────────────────────────

const later = '9999-12-31';
/** 最急的在前：逾期 → 急迫性 → 希望完成日早的（未填排最後） */
const byUrgency = (today: string) => (a: Requirement, b: Requirement) =>
  Number(isOverdue(b, today)) - Number(isOverdue(a, today)) ||
  PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) ||
  (a.desired_date || later).localeCompare(b.desired_date || later);

export default function RequirementOverview({ reqs, scope, region, onRegion, onSelect, onShowAll, dense = false }: {
  /** 已套用區域以外的篩選 */
  reqs: Requirement[];
  scope: OverviewScope;
  region: 'all' | Place;
  onRegion: (region: 'all' | Place) => void;
  onSelect: (req: Requirement) => void;
  /** 到「全部需求」看目前選的區域 */
  onShowAll: () => void;
  dense?: boolean;
}) {
  const today = todayStr();
  const list = useMemo(() => (scope === 'all' ? reqs : reqs.filter(isActive)), [reqs, scope]);
  const at = (place: Place) => list.filter((r) => inPlace(r, place));
  const counts = Object.fromEntries(REGION_ORDER.map((r) => [r, at(r).length])) as Record<Region, number>;
  const unset = at('unset');
  const step = levelStep(Math.max(...Object.values(counts)));
  const longest = Math.max(1, unset.length, ...Object.values(counts));

  // 有未指定的產品時多一欄，各欄加起來才會等於合計
  const products = [
    ...SOFTWARE_ORDER.map((s) => ({ label: softwareStyle[s].label, match: (r: Requirement) => r.software === s })),
    ...(list.some((r) => !softwareOf(r.software)) ? [{ label: '未指定', match: (r: Requirement) => !softwareOf(r.software) }] : []),
  ];
  const overdue = (items: Requirement[]) => items.filter((r) => isOverdue(r, today)).length;

  const panel = useRef<HTMLElement>(null);
  // 換內容後按鈕會消失，焦點要移到新的內容；從地圖選的，焦點留在原本的標籤
  const next = useRef<{ focus: string | null } | null>(null);
  const pick = (place: Place, focus = true) => {
    const closing = region === place;
    next.current = { focus: focus ? (closing ? `[data-place="${place}"]` : 'h2') : null };
    onRegion(closing ? 'all' : place);
  };
  useEffect(() => {
    const target = next.current;
    next.current = null;
    if (!target) return;
    if (target.focus) panel.current?.querySelector<HTMLElement>(target.focus)?.focus({ preventScroll: true });
    if (region === 'all') return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.current?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }, [region]);

  const places: Place[] = [...REGION_ORDER].sort((a, b) => counts[b] - counts[a]);
  if (unset.length) places.push('unset');

  return (
    <div className="rmap">
      <div className="rmap-grid">
        <section className="rmap-map" aria-label="需求地圖">
          <h2>{scope === 'all' ? '所有需求' : '未完成的需求'} <b>{list.length}</b> 項</h2>
          <p>
            {unset.length > 0
              ? <>其中 <button onClick={() => pick('unset')}>{unset.length} 項沒有填區域</button>，不會出現在地圖上</>
              : list.length > 0 ? '每一項都填了區域' : '目前的篩選條件下沒有需求'}
          </p>
          <RegionMap counts={counts} step={step} size={dense ? 'mobile' : 'desktop'}
            selected={region === 'all' || region === 'unset' ? null : region} onPick={(r) => pick(r, false)} />
          <div className="rmap-key">
            {[0, 1, 2, 3, 4].map((level) => <span key={level} data-level={level}><i />{levelLabel(level, step)}</span>)}
            <span>顏色越深、地面越高，需求越多</span>
          </div>
        </section>
        <section className="rmap-panel" aria-label="區域明細" ref={panel}>
          {region === 'all' ? (
            <>
              <h2 tabIndex={-1}>各區域數量</h2>
              <ul className="rmap-rank">
                {places.map((place) => {
                  const items = at(place);
                  const late = overdue(items);
                  return (
                    <li key={place}>
                      <button data-place={place} onClick={() => pick(place)}
                        data-level={place === 'unset' ? 'unset' : levelOf(items.length, step)}>
                        <span>{placeName(place)}{late > 0 && <small>逾期 {late}</small>}</span>
                        <b>{items.length}</b>
                        <span className="rmap-track">
                          {items.length > 0 && <i style={{ width: `${(items.length / longest) * 100}%` }} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <RegionDetail name={placeName(region)} items={at(region)} products={products} today={today}
              onBack={() => pick(region)} onSelect={onSelect} onShowAll={onShowAll} />
          )}
        </section>
      </div>
      <section className="rmap-table">
        <h2>各區域的產品分布</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">區域</th>
              {products.map(({ label }) => <th key={label} scope="col">{label}</th>)}
              <th scope="col">合計</th>
              <th scope="col">逾期</th>
            </tr>
          </thead>
          <tbody>
            {[...REGION_ORDER, ...(unset.length ? ['unset' as const] : [])].map((place) => {
              const items = at(place);
              const late = overdue(items);
              const cell = (n: number) => (n ? { children: n } : { children: '–', className: 'rmap-zero' });
              return (
                <tr key={place} data-on={region === place || undefined}>
                  <th scope="row"><button onClick={() => pick(place)}>{placeName(place)}</button></th>
                  {products.map(({ label, match }) => <td key={label} {...cell(items.filter(match).length)} />)}
                  <td {...cell(items.length)} />
                  <td {...(late ? { children: late, className: 'rmap-late' } : cell(0))} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function RegionDetail({ name, items, products, today, onBack, onSelect, onShowAll }: {
  name: string;
  items: Requirement[];
  products: { label: string; match: (r: Requirement) => boolean }[];
  today: string;
  onBack: () => void;
  onSelect: (req: Requirement) => void;
  onShowAll: () => void;
}) {
  const order = STATUS_ORDER as string[];
  const statuses = [...new Set(items.map((r) => r.status as string))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const rows = products.map(({ label, match }) => ({ label, count: items.filter(match).length })).filter((p) => p.count);
  const longest = Math.max(...rows.map((p) => p.count));
  const urgent = items.filter(isActive).sort(byUrgency(today)).slice(0, 4);
  return (
    <>
      <button className="rmap-back" onClick={onBack}>‹ 全部區域</button>
      <div className="rmap-total"><h2 tabIndex={-1}>{name}</h2><b>{items.length}</b><span>項</span></div>
      {items.length === 0 ? <p className="rmap-empty">目前的篩選條件下沒有需求。</p> : (
        <>
          <ul className="rmap-tags" aria-label="進度">
            {statuses.map((status) => {
              const { label, color, bg, border } = reqmtStatusOf(status);
              return <li key={status} style={{ color, background: bg, borderColor: border }}>{label} {items.filter((r) => r.status === status).length}</li>;
            })}
          </ul>
          <ul aria-label="產品">
            {rows.map(({ label, count }) => (
              <li key={label} className="rmap-product">
                <span>{label}</span><i style={{ width: `${(count / longest) * 100}%` }} /><b>{count}</b>
              </li>
            ))}
          </ul>
          {urgent.length > 0 && (
            <>
              <h3>最急的需求</h3>
              <ul className="rmap-urgent">
                {urgent.map((r) => {
                  const pri = priStyle[r.priority as Priority] ?? priStyle.medium;
                  return (
                    <li key={r.id}>
                      <button onClick={() => onSelect(r)}>
                        <em style={{ color: pri.color, background: pri.bg }} title={`急迫性：${pri.label}`}>{pri.label}</em>
                        <span>{requirementTitle(r)}</span>
                        {isOverdue(r, today) && <small>逾期</small>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <button className="rmap-all" onClick={onShowAll}>看這 {items.length} 項需求</button>
        </>
      )}
    </>
  );
}

// ── 海上的裝飾 ───────────────────────────────────────────────────────

function Whale() {
  return (
    <svg className="rmap-whale" viewBox="0 0 130 82" aria-hidden="true">
      <path d="M44 14c-2-8-9-9-13-6m13 6c0-9 6-12 12-9" fill="none" stroke="#6bb4e8" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 48c0-20 18-30 42-28 24 2 34 18 52 15 6-1 8-5 6-9-2-5-3-10 0-13 7 1 11 6 12 11 3-3 6-3 9-2-1 10-7 16-15 19-6 24-28 33-58 33C28 74 8 68 8 48Z" fill="#7cc0f0" stroke="#2c3b66" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M12 57c14 7 42 8 62 1-4 11-16 14-28 14C28 72 16 67 12 57Z" fill="#fff" />
      <circle cx="30" cy="44" r="3.6" fill="#2c3b66" />
      <path d="M17 51q5 5 10 1" fill="none" stroke="#2c3b66" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="38" cy="51" rx="5" ry="3" fill="#ffb3b8" />
    </svg>
  );
}

function Boat() {
  return (
    <svg className="rmap-boat" viewBox="0 0 70 62" aria-hidden="true" stroke="#2c3b66" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M35 40V5" />
      <path d="M39 8c12 6 17 16 17 26H39Z" fill="#ff9b8a" />
      <path d="M31 14C22 20 17 27 16 34h15Z" fill="#fff" />
      <path d="M8 41h54c-2 10-8 15-15 15H23C15 56 10 51 8 41Z" fill="#ffd977" />
    </svg>
  );
}
