/** Decorative landscape, scaled independently of interface text. */
function Forest({from, to, base, rise, size, color, shore = 240}: {
  from: number; to: number; base: number; rise: number; size: number; color: string; shore?: number;
}) {
  const count = Math.ceil((to - from) / (size * .15));
  return <g fill={color}>
    <path d={`M${from} ${base}l${to-from} ${-rise}V${shore}H${from}Z`} />
    {Array.from({length:count}, (_,i) => {
      const t = i/count;
      const h = size * (.35 + .75 * Math.abs(Math.sin(i * 7.1 + from))) * (.4 + t * .8);
      return <path key={i} transform={`translate(${from+t*(to-from)} ${base-rise*t+3}) scale(${h/100})`}
        d="M0-100 12-60 6-63 17-34 10-37 24 0H-24L-10-37-17-34-6-63-12-60Z" />;
    })}
  </g>;
}

export function AlpineView() {
  return <svg aria-hidden="true" viewBox="0 0 800 240" className="alpine-view" preserveAspectRatio="xMaxYMax slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#d2e7ff" /><stop offset=".67" stopColor="#f5faff"/>
      </linearGradient>
      <linearGradient id="ridge" x2="0" y2="1">
        <stop stopColor="#4b86d0"/><stop offset="1" stopColor="#a7cff6"/>
      </linearGradient>
      <linearGradient id="water" x2="0" y2="1">
        <stop stopColor="#f3faff"/><stop offset="1" stopColor="#91c5f4"/>
      </linearGradient>
      <linearGradient id="mist">
        <stop stopColor="#eaf3ff"/><stop offset=".45" stopColor="#eaf3ff" stopOpacity="0"/>
      </linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0h800v240H0z" />
    <circle fill="#ffce87" cx="380" cy="87" r="34"/>
    <path fill="#fff" opacity=".77" d="M200 70h157l-54-4q-9-8-27-4-14-20-40 1ZM552 43h212l-70-4q-15-15-32-6-21-30-54 0-13-4-22 5ZM288 102h170l-37-4q-19-6-38 0Z"/>
    <path stroke="#5581b6" strokeLinecap="round" strokeWidth="1.6" fill="none" d="M416 47q6 0 10 4 3-6 10-7m-4 20q6 0 8 3 3-4 7-5m-54-27q4 0 6 3 2-4 7-5"/>
    <path fill="#c0dbf6" d="M0 115l86-30 84 26 71-30 37 22 51-16 56 39 112-61 95 30 102-45 37 18 69-30v163H0Z"/>
    <path fill="#94bdea" d="m157 168 90-52 32-3 44-23 25 14 36 9 43 29 80-40 93-26 52 14 56-35 31 20 25-2 36 18v102H181Z"/>
    <path fill="#f5faff" d="m278 114 45-24 25 14 36 9-33-3-20-8 4 7-14-6-21 11 6-7ZM652 90l56-35 31 20-15-2-11-8 7 14-19-13 1 8-12 1-13 10Z"/>
    <path fill="url(#ridge)" d="m254 184 101-39 43-9 48-35 22-2 34-30 16-3 43-42 30 27 16 5 38 35 22 7 66 44 67 7v42Z"/>
    <path fill="#3873bd" d="m561 24 30 27 16 5 38 35 22 7 66 44-53-19-34-7-40-24-7 2 33 36-47-29-17-22-26-2 13-22Z"/>
    <path fill="#fff" d="m417 123 29-22 22-2 34-30 16-3 43-42 30 27 16 5 38 35-38-24-14 1-19-15 6 19-19-22-24 44 3-22-15 7 10-17-13 10-14 3-25 34 5-20-18 16-13-1Z"/>
    <path fill="#d8edff" d="m561 24-6 23-20 15-13 10 17-21ZM578 49l26 12 19 16-16-10-14 1ZM412 128l38-22-15 16 29-9-64 30ZM506 99l22-14-24 30-41 17Z"/>
    <path fill="#81b3e9" d="m0 96 95 22 33-7 108 39 90 10 104-15 85-24 79 19 95 16 111-32v73H0Z"/>
    <path fill="#6299d7" d="m0 125 127-4 27 11 48-6 83 18 130 38 77-16 104-19 51-28 52-7 101-41v128H0Z"/>
    <path fill="#427ebf" d="m0 178 86-42 88 9 79 13 89 23 132 9 98-15 78-33 41-4 109-34v92H0Z"/>
    <path fill="url(#water)" d="M0 188h800v52H0Z"/>
    <path fill="#73abdf" opacity=".55" d="m545 190 170 1-53 6-55 1-56 9-59-1 36-7-62 1ZM73 204l241-9 67 4-51 5Z"/>
    <path stroke="white" opacity=".85" d="M374 199h84m26 5h69m-188 19h52m-19-7h91m-154-9h79m139 1h65m-18-10h34"/>
    <path fill="#356ba7" d="M0 140q147 4 252 36l90 9 60 7-402 18Z"/>
    <path fill="#235998" d="m800 127-95 21-75 26-126 19 296-1Z"/>
    <Forest from={536} to={800} base={191} shore={192} rise={62} size={38} color="#235998"/>
    <path fill="#16477f" d="M800 143q-50 15-76 24t-105 33l-56 12-75 28h312Z"/>
    <Forest from={613} to={804} base={209} shore={213} rise={64} size={62} color="#16477f"/>
    <Forest from={671} to={815} base={242} rise={47} size={97} color="#103769"/>
    <path fill="#3979b7" d="M0 183q128-22 255 20l107 37H0Z"/>
    <path fill="url(#mist)" d="M0 0h800v240H0Z"/>
  </svg>;
}
