import { F } from './ConfigIcon';

const GEAR = 'M' + Array.from({ length: 8 }, (_, i) =>
  [[30, -0.27], [39, -0.17], [39, 0.17], [30, 0.27]].map(([r, turn]) => {
    const a = (i * Math.PI) / 4 + turn;
    return `${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`;
  }).join('L')).join('L') + 'z';

/** 故障排除首頁的風景：山丘上的修理小屋。純裝飾。 */
export function RepairHut() {
  return (
    <svg className="cfg-hills" viewBox="0 0 800 240" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <g className="cfg-icon" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g fill="#fff">
          <path opacity=".85" d="M160 72h101a14 14 0 0 0-4-28 23 23 0 0 0-44-7 20 20 0 0 0-32 10 13 13 0 0 0-21 25z" />
          <path d="M690 48h78a11 11 0 0 0-3-22 18 18 0 0 0-34-5 15 15 0 0 0-25 7 10 10 0 0 0-16 20z" />
        </g>
        <path fill="#ffd9b8" d="M40 240Q150 130 290 172t230-10 280-38v116z" />
        <path fill="#a6e3b4" d="M0 240q120-66 280-38t270 2 250-14v50z" />
        <path fill="#7fd598" d="M470 240q70-78 176-78 96 0 154 46v32z" />
        <g stroke="#2c3b66" strokeWidth="4">
          <path d="M752 206v-21" />
          <circle fill="#4dbb78" cx="752" cy="175" r="15" />
          <g transform="translate(640 176)">
            <path fill="#fff6e0" d="M-52 0v-54h104V0z" />
            <path fill="#ffb083" d="M-58-52v-10l24-20v20l24-20v20l24-20v20l24-20 20 20v10z" />
            <path fill="#fff" d="M-26 0v-26h52V0z" />
            <path d="M-26-17h52M-26-9h52" />
            <path fill="#ffd65c" d="M32-84v-16h14v24" />
            {F(0, -39, 0.9)}
            <path fill="#b3c2da" d={GEAR} transform="translate(-62 -28) scale(.5)" strokeWidth="7" />
            <circle fill="#fff" cx="-62" cy="-28" r="7.5" strokeWidth="3.5" />
          </g>
          <g transform="translate(500 212) scale(.8)">
            <path strokeWidth="6" d="M-30 0 0-34" />
            <path fill="#b3c2da" d="M-8-28a16 16 0 1 1 20 10l-10-3z" />
          </g>
        </g>
      </g>
    </svg>
  );
}
