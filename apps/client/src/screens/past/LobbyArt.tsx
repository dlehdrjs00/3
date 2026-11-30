/**
 * 로비 그림 — 한 새장을 가운데 두고 왼쪽은 등잔 빛(과거), 오른쪽은 차가운 발굴대(미래). [담당: 과거·로비 UI 작업자]
 * 장식용 그림이다(내용은 옆 글에 모두 있다).
 */
export function LobbyArt() {
  const bars = [128, 144, 160, 176, 192];
  const cage = (
    <g>
      <circle cx="160" cy="34" r="6" fill="none" stroke-width="3" />
      <path d="M118 124 L118 76 Q118 40 160 40 Q202 40 202 76 L202 124" fill="none" stroke-width="3" />
      {bars.map((x) => {
        const top = 40 + Math.pow(Math.abs(x - 160) / 42, 2) * 36;
        return <line key={x} x1={x} y1={top + 1} x2={x} y2="124" stroke-width="2" />;
      })}
      <rect x="198" y="84" width="12" height="7" rx="2" stroke-width="2" fill="none" />
      <rect x="110" y="124" width="100" height="10" rx="2" stroke-width="2.5" fill="none" />
    </g>
  );
  return (
    <svg class="lobby-art" viewBox="0 0 320 160" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="la-lamp" cx="70" cy="104" r="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffcf7a" stop-opacity="0.7" />
          <stop offset="35%" stop-color="#ffb547" stop-opacity="0.25" />
          <stop offset="100%" stop-color="#ffb547" stop-opacity="0" />
        </radialGradient>
        <clipPath id="la-left">
          <rect x="0" y="0" width="160" height="160" />
        </clipPath>
        <clipPath id="la-right">
          <rect x="160" y="0" width="160" height="160" />
        </clipPath>
        <pattern id="la-grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0 L0 0 0 16" fill="none" stroke="#a9b7c1" stroke-width="0.8" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="160" height="160" fill="#14100c" />
      <rect x="0" y="0" width="160" height="160" fill="url(#la-lamp)" />
      <rect x="160" y="0" width="160" height="160" fill="#dfe6ea" />
      <rect x="160" y="0" width="160" height="160" fill="url(#la-grid)" />
      {/* 등잔 */}
      <g transform="translate(58 112)">
        <path d="M-14 0 Q0 12 14 0 Z" fill="#8a5a2b" />
        <path d="M0 -4 Q-6 -14 0 -24 Q6 -14 0 -4 Z" fill="#ffb547" />
      </g>
      {/* 돋보기 */}
      <g transform="translate(262 108)" fill="none" stroke="#2c5d8f" stroke-width="4">
        <circle cx="0" cy="0" r="14" />
        <line x1="10" y1="10" x2="24" y2="24" stroke-linecap="round" />
      </g>
      <g clip-path="url(#la-left)" stroke="#ffb547">
        {cage}
      </g>
      <g clip-path="url(#la-right)" stroke="#2c5d8f">
        {cage}
      </g>
      <line x1="160" y1="8" x2="160" y2="152" stroke="#6b6359" stroke-width="1.5" stroke-dasharray="4 5" />
      <text x="14" y="26" fill="#f3e6d0" font-size="14" font-weight="700">
        ⌂ 과거
      </text>
      <text x="306" y="26" fill="#14202a" font-size="14" font-weight="700" text-anchor="end">
        미래 ⌕
      </text>
    </svg>
  );
}
