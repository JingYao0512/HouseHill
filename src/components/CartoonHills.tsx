/** 設定指引首頁的風景：太陽、雪山，和山丘上的小房子（HouseHill）。純裝飾。 */
export function CartoonHills() {
  return (
    <svg className="cfg-hills" viewBox="0 0 800 240" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g fill="#fff">
        <path d="M150 74h118a17 17 0 0 0-5-33 27 27 0 0 0-50-9 23 23 0 0 0-38 12 16 16 0 0 0-25 30z" opacity=".75"/>
        <path d="M652 66h112a16 16 0 0 0-4-31 26 26 0 0 0-49-8 22 22 0 0 0-36 11 15 15 0 0 0-23 28z"/>
      </g>
      <g>
        <circle cx="372" cy="68" r="32" fill="#ffd65c"/>
        <g stroke="#ffc22e" strokeWidth="6">
          <path d="M372 20v-7M372 123v-7M324 68h-7M427 68h-7M338 34l-5-5M406 34l5-5M338 102l-5 5M406 102l5 5"/>
        </g>
        <g fill="#2c3b66">
          <ellipse cx="363" cy="65" rx="3.2" ry="4.2"/>
          <ellipse cx="381" cy="65" rx="3.2" ry="4.2"/>
        </g>
        <path d="M366 73q6 6 12 0" stroke="#2c3b66" strokeWidth="3"/>
        <g fill="#ff8fa6" opacity=".8">
          <ellipse cx="355" cy="73" rx="5" ry="3"/>
          <ellipse cx="389" cy="73" rx="5" ry="3"/>
        </g>
      </g>
      <path d="M40 240Q150 130 290 172t230-10 280-38v116z" fill="#a9def0"/>
      <g transform="translate(-52 0)">
        <path d="M430 200 516 84q12-15 24 0l86 116z" fill="#8fb9f2"/>
        <path d="m516 84-22 30 14 10 12-9 13 12 12-11 15 8 4-10-24-30q-12-15-24 0z" fill="#fff"/>
        <g fill="#2c3b66">
          <ellipse cx="518" cy="146" rx="3.4" ry="4.4"/>
          <ellipse cx="540" cy="146" rx="3.4" ry="4.4"/>
        </g>
        <path d="M523 154q6 6 12 0" stroke="#2c3b66" strokeWidth="3"/>
        <g fill="#ff8fa6" opacity=".7">
          <ellipse cx="508" cy="155" rx="5.5" ry="3.2"/>
          <ellipse cx="550" cy="155" rx="5.5" ry="3.2"/>
        </g>
      </g>
      <path d="M0 240q120-66 280-38t270 2 250-14v50z" fill="#8edfa6"/>
      <path d="M470 240q70-78 176-78 96 0 154 46v32z" fill="#6fce8f"/>
      <g stroke="#2c3b66" strokeWidth="4">
        <path d="M614 172v-50h72v50z" fill="#fff6e0"/>
        <path d="M602 126 650 84l48 42z" fill="#ff8b8f"/>
        <path d="M672 98V80h12v29" fill="#ffd65c"/>
        <path d="M641 172v-15a9 9 0 0 1 18 0v15z" fill="#ffb083"/>
      </g>
      <g fill="#2c3b66">
        <ellipse cx="637" cy="137" rx="3.2" ry="4.2"/>
        <ellipse cx="663" cy="137" rx="3.2" ry="4.2"/>
      </g>
      <path d="M644 142q6 6 12 0" stroke="#2c3b66" strokeWidth="3"/>
      <g fill="#ff8fa6" opacity=".8">
        <ellipse cx="628" cy="145" rx="5" ry="3"/>
        <ellipse cx="672" cy="145" rx="5" ry="3"/>
      </g>
      <g stroke="#2c3b66" strokeWidth="4">
        <path d="M562 206v-22M740 200v-26M424 218v-16"/>
        <g fill="#4dbb78">
          <circle cx="562" cy="168" r="18"/>
          <circle cx="740" cy="154" r="22"/>
          <circle cx="424" cy="189" r="15"/>
        </g>
      </g>
      <path d="M650 174q-6 26-52 38t-42 28h54q0-14 34-28t24-38z" fill="#ffe9b8"/>
      <g fill="#fff">
        <circle cx="700" cy="206" r="4"/>
        <circle cx="714" cy="218" r="4"/>
        <circle cx="520" cy="222" r="4"/>
        <circle cx="476" cy="226" r="3.5"/>
        <circle cx="330" cy="222" r="3.5"/>
      </g>
      <g fill="#ff9db8">
        <circle cx="726" cy="204" r="4"/>
        <circle cx="536" cy="212" r="3.5"/>
        <circle cx="372" cy="226" r="4"/>
      </g>
    </svg>
  );
}
