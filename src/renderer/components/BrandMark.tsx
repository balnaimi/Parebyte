export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="brand-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f766e" />
          <stop offset="0.55" stopColor="#0b3b44" />
          <stop offset="1" stopColor="#0a1822" />
        </linearGradient>
        <linearGradient id="brand-wave" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#99f6e4" />
          <stop offset="1" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="url(#brand-bg)" />
      <rect x="1" y="1" width="38" height="38" rx="11" fill="none" stroke="rgba(153,246,228,0.28)" />
      <g fill="url(#brand-wave)">
        <rect x="8" y="17" width="2.6" height="6" rx="1.3" />
        <rect x="12.3" y="13" width="2.6" height="14" rx="1.3" />
        <rect x="16.6" y="9.5" width="2.6" height="21" rx="1.3" />
        <rect x="20.9" y="14" width="2.6" height="12" rx="1.3" />
        <rect x="25.2" y="11.5" width="2.6" height="17" rx="1.3" />
        <rect x="29.5" y="16" width="2.6" height="8" rx="1.3" />
      </g>
      <path d="M24.8 6.5v27" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M22.6 6.5h4.4l-2.2 3.4z" fill="#fb7185" />
    </svg>
  );
}
