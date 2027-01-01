import { createElement, Fragment, type ReactNode } from 'react';
import './ConfigIcon.css';

/**
 * 「設定指引」的卡通圖示。每個分類一張，畫在 96×96 的格子裡。
 * 類別名稱是顏色：m 主色、l 淺主色、w 白、y 黃、r 紅、g 綠、s 膚色、x 底片、n 不填色、d2 主色深線（見 ConfigIcon.css）。
 */
const art = (...parts: ReactNode[]) => createElement(Fragment, null, ...parts);
const P = (className: string, d: string) => <path className={className} d={d} />;
const R = (x: number, y: number, width: number, height: number, rx: number, className: string) =>
  <rect {...{ x, y, width, height, rx, className }} />;
const C = (cx: number, cy: number, r: number, className: string) => <circle {...{ cx, cy, r, className }} />;
const E = (cx: number, cy: number, rx: number, ry: number, className: string) =>
  <ellipse {...{ cx, cy, rx, ry, className }} />;
const T = (x: number, y: number, text: string) => <text className="tx" x={x} y={y}>{text}</text>;
const G = (transform: string, ...parts: ReactNode[]) => createElement('g', { transform }, ...parts);
const HI = (d: string) => P('hi', d);
const SH = (width = 26, x = 48) => E(x, 90, width, 3.5, 'sh');
const ST = (x: number, y: number, scale = 1) =>
  <path className="y tw" transform={`translate(${x} ${y}) scale(${scale})`}
    d="M0-8q1.5 6.5 8 8-6.5 1.5-8 8-1.5-6.5-8-8 6.5-1.5 8-8z" />;

const mouths = {
  smile: P('n', 'M-4.5 4.5q4.5 4.5 9 0'),
  open: P('mo', 'M-5.5 3.5h11q-.5 7.5-5.5 7.5t-5.5-7.5z'),
  wow: E(0, 7, 2.6, 3.2, 'mo'),
  sleep: art(P('n', 'M-12 0q3 3 6 0M6 0q3 3 6 0'), P('n', 'M-3 6q3 2.5 6 0')),
};
const eyes = art(E(-8, 0, 2.7, 3.5, 'k'), E(8, 0, 2.7, 3.5, 'k'), C(-7, -1.3, 1.1, 'e'), C(9, -1.3, 1.1, 'e'));
export const F = (x: number, y: number, scale = 1, mood: keyof typeof mouths = 'smile') =>
  <g className="f" transform={`translate(${x} ${y}) scale(${scale})`}>
    {E(-14, 5.5, 4, 2.5, 'ck')}{E(14, 5.5, 4, 2.5, 'ck')}{mood !== 'sleep' && eyes}{mouths[mood]}
  </g>;
/** 左半日、右半夜的臉，兩邊眼睛顏色相反。 */
const HALF_FACE = <g className="f" transform="translate(48 45)">
  {E(-10, 0, 3, 4, 'k')}{E(10, 0, 3, 4, 'e')}{P('n', 'M-6 6q3 4 6 4')}{P('wl', 'M0 10q3 0 6-4')}
  {E(-17, 7, 4, 2.5, 'ck')}{E(17, 7, 4, 2.5, 'ck')}
</g>;

const BONE = () => P('w', 'M36 36a11 11 0 1 1 12-13a11 11 0 1 1 12 13v24a11 11 0 1 1-12 13a11 11 0 1 1-12-13z');
/** 一張小照片：山丘和太陽。 */
const HILL = (x: number, y: number, w: number, h: number) => art(
  R(x, y, w, h, 6, 'w'),
  P('gs', `M${x + 2} ${y + h - 4}q${w * .25}-${h * .55} ${w * .5}-${h * .22}t${w * .5 - 4}-${h * .12}v${h * .34 - 1}q0 3-3 3h-${w - 10}q-3 0-3-3z`),
  C(x + w * .72, y + h * .28, h * .13, 'ys'),
  R(x, y, w, h, 6, 'n'),
);
const CHECK = (x: number, y: number, r: number) =>
  art(C(x, y, r, 'g'), P('n', `M${x - r * .42} ${y + r * .04}l${r * .32} ${r * .34} ${r * .55}-${r * .66}`));
const PLUS = (x: number, y: number, r: number) =>
  art(C(x, y, r, 'g'), P('n', `M${x - r * .45} ${y}h${r * .9}M${x} ${y - r * .45}v${r * .9}`));
const Z = (x: number, y: number) => P('n d2', `M${x} ${y}h7l-7 8h7M${x + 11} ${y - 12}h9l-9 10h9`);
const CLOUD = 'M27 68a17 17 0 0 1-3-33.7a23 23 0 0 1 44-6.3a20 20 0 0 1 2 40z';
const GEAR = 'M' + Array.from({ length: 8 }, (_, i) =>
  [[30, -.27], [39, -.17], [39, .17], [30, .27]].map(([r, turn]) => {
    const a = i * Math.PI / 4 + turn;
    return `${(48 + r * Math.sin(a)).toFixed(1)} ${(47 - r * Math.cos(a)).toFixed(1)}`;
  }).join('L')).join('L') + 'z';

const icons: Record<string, ReactNode> = {
  // 第一層
  fpd: art(SH(), P('n','M38 78v9M58 78v9M20 48q-10 3-9 15M76 48q11-3 9-17'), R(20,8,56,72,13,'m'), R(28,16,40,44,8,'w'), F(48,34,1.05,'open'), C(48,70,3.5,'y'), HI('M26 42V22q0-8 7-8')),
  generator: art(P('beam','M34 58 16 88h64L62 58z'), P('n d2','M39 66l-6 14M48 66v14M57 66l6 14'), P('n','M48 4v10'), R(12,13,72,33,16.5,'m'), P('l','M35 46h26l4 12H31z'), F(48,27,1.05), HI('M20 30q0-10 9-11')),
  image: art(SH(28), R(14,8,68,76,14,'x'), G('translate(48 47) rotate(12) scale(.86) translate(-48 -48)', BONE()), F(48.5,43,.68,'open'), ST(26,24,.9), ST(70,68,1.15), HI('M20 60V24q0-10 9-10')),
  exam: art(SH(34,50), P('n','M78 12v74M66 87h24'), R(64,34,15,34,6,'w'), P('n','M52 66l12-10'), P('m','M18 86V68q0-16 17-16t17 16v18z'), C(35,33,19,'s'), P('hair','M16 31c0-13 9-19 19-19s19 6 19 19c-8 0-13-4-15-9-4 6-13 9-23 9z'), F(35,36,.86,'open')),
  display: art(SH(24), P('l','M40 68h16l4 15H36z'), P('n','M29 85h38'), R(8,11,80,58,13,'m'), R(17,20,62,40,7,'w'), P('n d2','M23 27h9M64 27h9M23 53h9M64 53h9'), F(48,37,1.05)),
  record: art(SH(), R(17,14,62,72,12,'m'), R(25,25,46,53,7,'w'), R(34,7,28,15,7,'y'), F(48,43,1,'open'), P('n d2','M35 62h26M35 70h16')),
  his: art(SH(36), P('l','M14 86V40a8 8 0 0 1 8-8h52a8 8 0 0 1 8 8v46z'), R(31,7,34,28,9,'m'), P('cross','M48 14v14M41 21h14'), R(21,42,9,11,3,'w'), R(66,42,9,11,3,'w'), F(48,52,.95), P('y','M39 86V76a9 9 0 0 1 18 0v10z'), P('n','M8 86h80')),
  pacs: art(SH(32), G('rotate(-8 46 22)', HILL(28,6,38,34)), R(13,38,70,25,9,'m'), R(13,62,70,24,9,'l'), F(48,48,.92,'open'), P('n','M26 74h22'), C(62,74,2.8,'y'), C(71,74,2.8,'g'), HI('M20 53v-3q0-6 6-6')),
  output: art(SH(32), R(28,7,40,30,5,'w'), R(11,28,74,42,13,'m'), F(48,42,1), C(75,38,2.6,'g'), P('n','M24 60h48'), HILL(29,60,38,28)),
  system: art(SH(), P('m',GEAR), C(48,47,21,'w'), F(48,44,.95,'open'), HI('M27 34q3-6 8-9')),
  retired: art(SH(32), P('l','M16 40 8 27h32l8 13zM80 40l8-13H56l-8 13z'), R(14,38,68,47,8,'m'), F(48,58,1.05,'sleep'), Z(64,16)),
  unsorted: art(SH(30), P('l','M16 44 9 32h31l8 12zM80 44l7-12H56l-8 12z'), R(15,43,66,43,8,'m'), F(48,61,1.05,'wow'), P('qm','M41 14a7.5 7.5 0 1 1 10.5 7q-3.5 1.7-3.5 5.5M48 34h.1')),
  // 第二層
  'fpd.exposure': art(P('n d2','M48 4v5M24 11l4 4M72 11l-4 4M14 32h6M82 32h-6M27 50l-3 3M69 50l3 3'), C(48,32,20,'y'), F(48,30,.95,'open'), R(12,62,72,24,10,'m'), R(21,69,54,10,4,'w')),
  'fpd.connection': art(SH(20), P('n d2 th','M20 27a40 40 0 0 1 56 0M31 38.5a25 25 0 0 1 34 0'), R(25,48,46,38,12,'m'), F(48,64,.95), HI('M31 66v-6q0-6 6-6')),
  'fpd.calibration': art(SH(22), C(48,46,36,'m'), C(48,46,25,'w'), P('n','M48 4v14M48 74v14M6 46h14M76 46h14'), F(48,44,1.05)),
  'fpd.panel': art(SH(28), R(8,30,36,44,8,'w'), P('n','M16 39v26M22 39v26M27 39v26M35 39v26'), P('l','M57 52V18a10 10 0 0 1 20 0v34a19 19 0 1 1-20 0z'), P('red','M67 28v34'), C(67,68,12,'r'), F(67,66,.56,'open'), P('n','M80 26h6M80 36h6')),
  'fpd.battery': art(SH(32), R(76,38,12,20,5,'l'), R(8,24,72,48,14,'w'), R(15,31,43,34,8,'g'), F(43,45,1.05,'open'), ST(76,18,.9)),
  'fpd.readout': art(SH(30), R(8,14,38,66,11,'m'), R(14,21,26,34,6,'w'), F(27,36,.74), C(27,67,3,'y'), P('n d2','M50 38h8M50 50h5'), G('rotate(9 72 46)', HILL(56,30,32,32)), P('n d2','M50 62h8')),
  'generator.connect': art(P('n','M36 6v20M60 6v20M48 72v6q0 9 10 9h22'), P('m','M23 28a4 4 0 0 1 4-4h42a4 4 0 0 1 4 4v20a25 25 0 0 1-50 0z'), F(48,44,1.05), P('y','M80 38 70 54h8l-3 12 12-17h-8z')),
  'generator.dose': art(SH(26), C(48,47,38,'m'), C(48,47,28,'w'), P('n','M27 47h4M65 47h4M33 32l3 3M48 26v4'), P('redl','M48 46 62 32'), C(48,46,4,'r'), F(48,57,.62,'open')),
  'image.crop': art(HILL(10,10,60,52), R(20,19,40,34,3,'dash'), P('blade','M84 28 58 68M46 40l30 30'), C(54,76,9.5,'r'), C(80,76,9.5,'r')),
  'image.rotate': art(P('n d2 th','M12 52a37 37 0 0 1 27-40M84 44a37 37 0 0 1-27 40'), P('df','M37 4l12 7-11 9zM59 92l-12-7 11-9z'), G('rotate(-10 48 48)', R(27,27,42,42,11,'m'), F(48,45,.98))),
  'image.tone': art(P('n','M48 3v6M48 85v6M5 47h6M85 47h6M18 17l4 4M74 73l4 4M18 77l4-4M74 21l4-4'), C(48,47,29,'y'), P('dk','M48 18a29 29 0 0 1 0 58z'), C(48,47,29,'n'), HALF_FACE),
  'image.grid': art(SH(), R(9,9,66,66,12,'w'), P('n d2','M20 19v46M30 19v46M40 19v40M50 19v30M60 19v22'), G('rotate(-32 64 64)', R(42,50,44,30,9,'m'), R(42,50,15,30,7,'w'), F(70,62,.62,'open'))),
  'image.mark': art(SH(28), R(13,10,70,74,19,'m'), P('Rb','M37 65V29h14a11.5 11.5 0 0 1 0 23H37M51 52l10 13'), P('Rw','M37 65V29h14a11.5 11.5 0 0 1 0 23H37M51 52l10 13'), ST(74,22,1), HI('M20 50V29q0-12 11-12')),
  'exam.flow': art(SH(34), R(30,14,30,18,7,'l'), R(8,24,80,56,15,'m'), C(48,52,22,'w'), F(48,50,.92,'open'), C(77,35,3.5,'y'), CHECK(76,74,13)),
  'exam.position': art(SH(18), P('n d2 th','M9 24V14a6 6 0 0 1 6-6h10M71 8h10a6 6 0 0 1 6 6v10M87 68v8a6 6 0 0 1-6 6h-8M23 82h-8a6 6 0 0 1-6-6v-8'), P('n th','M30 60 20 50M66 60l10-10'), P('m','M32 86V68q0-14 16-14t16 14v18z'), C(48,36,18,'s'), P('hair','M30 34c0-12 8-18 18-18s18 6 18 18c-8 0-12-4-14-8-4 5-12 8-22 8z'), F(48,39,.8,'open')),
  'exam.combine': art(SH(30), R(10,10,46,58,10,'w'), P('n d2','M20 24h20M20 34h10'), R(34,26,50,60,11,'m'), F(59,50,1,'open'), PLUS(80,26,12)),
  'exam.emergency': art(SH(34), P('n','M48 4v7M16 16l6 6M80 16l-6 6'), P('r','M21 68V47a27 27 0 0 1 54 0v21z'), F(48,48,1.05,'wow'), R(11,66,74,19,8,'l'), HI('M29 50q0-13 9-18')),
  'display.screen': art(SH(30), R(8,12,80,70,12,'w'), P('m','M8 30v-6a12 12 0 0 1 12-12h56a12 12 0 0 1 12 12v6z'), C(19,21,2.2,'e'), C(27,21,2.2,'e'), P('l','M62 30h26v40a12 12 0 0 1-12 12H62z'), P('n','M69 42h11M69 52h11M69 62h8'), F(35,52,.95)),
  'display.corner': art(SH(30), R(9,8,78,76,13,'w'), P('n d2 th','M19 20h16M19 28h9M61 20h16M68 28h9M19 73h16M19 65h9M61 73h16M68 65h9'), C(48,46,17,'m'), F(48,44,.85,'open')),
  'display.viewer': art(P('n','M64 62l8 8'), G('rotate(45 78 76)', R(66,70,28,13,6.5,'y')), C(41,40,33,'m'), C(41,40,23,'w'), F(41,39,1.05,'open'), HI('M26 34q3-8 11-10')),
  'display.locale': art(SH(22), C(42,50,34,'m'), P('gs','M12 40q10-16 24-20 8 6 0 12t-6 12-12 6-9-4zM60 34q8-2 13 6 4 12-2 22-8-2-10-10t-1-18zM26 72q10-6 18 2l2 9q-12 2-22-6z'), C(42,50,34,'n'), F(44,50,1.05,'open'), P('w','M58 6h24a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7h-9l-8 8v-8h-7a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z'), P('n','M65 26l5-13 5 13M67 22h6')),
  'record.create': art(SH(26,42), P('m','M12 86V76q0-18 28-18t28 18v10z'), C(40,36,22,'s'), P('hair','M18 34c0-15 10-22 22-22s22 7 22 22c-10 0-15-5-17-10-5 7-15 10-27 10z'), F(40,39,.98,'open'), PLUS(75,62,14)),
  'record.list': art(SH(30), R(9,7,54,76,10,'w'), P('n d2 th','M20 22h32M20 34h24M20 46h14M20 58h10'), P('n','M76 76l8 9'), P('hand','M77 77l8 9'), C(61,58,22,'m'), C(61,58,15,'w'), F(61,56,.7)),
  'his.connect': art(P('dash2','M26 38q2-24 22-24t22 24'), R(6,42,40,42,8,'l'), R(16,31,20,17,5,'m'), P('cross sm','M26 35v9M21.5 39.5h9'), F(26,59,.72), P('n','M18 84v-7h16v7'), R(52,42,38,30,8,'m'), R(57,47,28,20,4,'w'), F(71,55,.62,'open'), P('n','M71 72v11M61 84h20')),
  'his.worklist': art(P('handle','M66 38 88 8'), P('hand','M66 38 88 8'), G('rotate(-10 40 30)', R(24,8,30,44,6,'w'), P('n d2','M31 16h15'), F(39,29,.66,'open')), P('net','M10 44q4 42 32 42t32-42z'), P('n d3','M20 46q4 28 16 39M34 46q0 24 8 40M50 46q2 24-8 40M64 46q-4 28-16 39M15 60h54M23 73h38'), P('n th','M10 44q32 10 64 0')),
  'his.format': art(P('m','M14 8h42a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9H32L20 59V48h-6a9 9 0 0 1-9-9V17a9 9 0 0 1 9-9z'), P('n th','M26 38l9-21 9 21M29 31h12'), P('w','M44 40h38a9 9 0 0 1 9 9v22a9 9 0 0 1-9 9h-5v10L65 80H44a9 9 0 0 1-9-9V49a9 9 0 0 1 9-9z'), P('n th','M63 47v5M51 53h24M55 53q4 13 18 18M71 53q-4 13-18 18')),
  'pacs.upload': art(P('m',CLOUD), F(47,46,1.1,'open'), P('y','M48 62 66 80H56v11H40V80H30z'), HI('M20 52q-1-11 9-12')),
  'pacs.dicom': art(P('m','M10 18a9 9 0 0 1 9-9h27q5 0 8 3l30 30q7 7 0 14L57 83q-7 7-14 0L13 53q-3-3-3-8z'), C(25,24,6,'w'), F(50,46,1.05), P('n','M25 24Q12 6 4 14')),
  'output.format': art(SH(), P('w','M18 16a9 9 0 0 1 9-9h30l21 21v49a9 9 0 0 1-9 9H27a9 9 0 0 1-9-9z'), P('l','M57 7v14a7 7 0 0 0 7 7h14z'), F(46,40,1), R(9,56,62,22,8,'m'), T(40,72.5,'JPG')),
  'output.content': art(SH(20), R(33,6,30,28,5,'w'), P('n','M42 15v6M54 15v6'), R(23,31,50,55,15,'m'), F(48,54,1.1,'open'), P('n','M38 74h20'), HI('M30 60V46q0-7 7-7')),
  'output.printer': art(SH(32), R(27,8,42,30,5,'w'), R(10,29,76,46,14,'m'), F(48,46,1.1,'open'), P('w','M27 64h42v19a4 4 0 0 1-4 4H31a4 4 0 0 1-4-4z'), P('n d2','M36 72h24M36 79h14')),
  'output.film': art(SH(26), R(18,14,60,72,9,'x'), G('translate(48 52) rotate(-10) scale(.66) translate(-48 -48)', BONE()), F(47.5,49,.52), P('wl','M26 27h9M61 27h9M26 76h9M61 76h9'), R(37,5,22,15,5,'y')),
  'system.startup': art(P('y','M38 72q-2 12 10 20 12-8 10-20z'), P('r','M30 48 14 62q-3 4-1 14l18-6zM66 48l16 14q3 4 1 14l-18-6z'), P('m','M48 4q22 20 22 46 0 14-6 24H32q-6-10-6-24 0-26 22-46z'), C(48,42,16,'w'), F(48,40,.76,'open'), HI('M34 46q0-16 7-26')),
  'system.database': art(SH(30), P('m','M14 22v50q0 14 34 14t34-14V22z'), P('n','M14 40q0 5 5 8M82 40q0 5-5 8M14 66q0 12 34 12t34-12'), E(48,21,34,13,'l'), F(48,52,1.15)),
  'system.backup': art(SH(32), P('m','M12 20a9 9 0 0 1 9-9h46l17 17v49a9 9 0 0 1-9 9H21a9 9 0 0 1-9-9z'), R(31,11,31,20,4,'w'), R(50,15,6,12,2,'k'), R(24,42,48,44,7,'w'), F(48,60,1,'open'), P('n d2','M36 78h24')),
  'system.disk': art(SH(36), R(8,20,80,62,15,'m'), F(48,39,1.1), R(18,58,60,15,7,'w'), P('gb','M23 65.5h31'), HI('M15 46V37q0-10 9-10')),
  'system.version': art(SH(32), R(15,36,66,50,9,'m'), P('n','M48 22v0'), R(9,24,78,19,8,'l'), P('y','M43 24h10v19H43z'), P('y','M48 24q-20 2-19-10 6-9 19 10 13-19 19-10 1 12-19 10z'), F(48,62,1.1,'open')),
  'system.log': art(SH(32), R(9,8,54,76,10,'m'), R(20,17,36,58,5,'w'), P('n d2','M28 29h20M28 39h20M28 49h10'), P('y','M38 76q8-6 8-20a19 19 0 0 1 38 0q0 14 8 20z'), P('n','M59 82q6 6 12 0'), F(65,58,.78,'wow')),
  'retired.pages': art(SH(30), R(8,14,80,68,12,'l'), P('m','M8 32v-6a12 12 0 0 1 12-12h56a12 12 0 0 1 12 12v6z'), F(48,54,1.15,'sleep'), C(19,23,2.2,'e'), C(27,23,2.2,'e')),
  // 故障排除
  'fix.hardware': art(SH(30), R(12,34,72,50,11,'m'), P('n','M34 34v-8a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6v8M12 52h72'), R(41,46,14,12,4,'y'), F(48,69,.85,'open')),
  'fix.network': art(SH(24), P('n d2 th','M20 27a40 40 0 0 1 56 0M31 38.5a25 25 0 0 1 34 0'), R(16,50,64,34,11,'m'), F(48,65,.95), C(27,67,2.8,'g'), C(69,67,2.8,'y')),
  'fix.pacs': art(SH(34), R(6,30,38,54,8,'l'), P('cross sm','M25 36v10M20 41h10'), F(25,62,.72), R(52,44,38,18,6,'m'), R(52,65,38,19,6,'l'), F(71,51,.6,'open'), P('dash2','M27 24q4-14 22-14t24 28')),
  'fix.security': art(SH(26), P('n th','M31 46V30a17 17 0 0 1 34 0v16'), R(18,42,60,44,13,'m'), F(48,61,1.05,'open'), HI('M26 60v-4q0-7 7-7')),
  'fix.healed': art(SH(26), P('y','M48 8l11.5 24 26.5 3.5-19.5 18.5 5 26.5L48 67.5 24.5 80.5l5-26.5L10 35.5 36.5 32z'), F(48,46,1.05,'open'), ST(84,16,.9), ST(12,18,.7)),
  'fix.run': art(P('n d2','M4 40h12M2 52h12M6 64h10'), G('rotate(8 52 44)', R(28,8,48,60,12,'m'), R(35,15,34,37,7,'w'), F(52,31,.9,'open')), P('n','M38 68 28 82l-7-3M58 70l10 12 8-2M76 40l10-8M28 44l-8 8')),
  'fix.search': art(SH(24), P('n','M64 62l8 8'), G('rotate(45 78 76)', R(66,70,28,13,6.5,'y')), C(41,40,33,'m'), C(41,40,23,'w'), F(41,40,1,'wow')),
  'retired.links': art(P('m','M8 40h22a16 16 0 0 1 0 34H8z'), P('n','M4 57h4M46 50h8M46 64h8'), F(26,55,.72,'sleep'), P('l','M92 40H78a16 16 0 0 0 0 34h14z'), Z(50,24)),
};

/**
 * name：第一層代碼，或「第一層.第二層」。管理員自訂的第二層沒有專屬圖示，沿用第一層的。
 * 顏色跟著第一層；fix.* 是故障排除用的圖示，由 color 指定要用哪一類的顏色。
 */
export function ConfigIcon({ name, color, className = '' }: { name: string; color?: string; className?: string }) {
  const category = name.split('.')[0];
  const has = (key: string) => Object.prototype.hasOwnProperty.call(icons, key);
  const key = has(name) ? name : has(category) ? category : 'unsorted';
  return (
    <span className={'cfg-icon ' + className} data-cat={color ?? category} aria-hidden="true">
      <svg viewBox="0 0 96 96">{icons[key]}</svg>
    </span>
  );
}
