/** Çarşı brand mark: a shop awning over a storefront (white, for use on the brand blue). */
export function CarsiMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M7 9.5a1.5 1.5 0 0 1 1.5-1.5h23a1.5 1.5 0 0 1 1.5 1.5V15a3.25 3.25 0 0 1-6.5 0 3.25 3.25 0 0 1-6.5 0 3.25 3.25 0 0 1-6.5 0A3.25 3.25 0 0 1 7 15z"
        fill="white"
      />
      <path d="M13.5 9v6M20 9v6M26.5 9v6" stroke="#175ac5" strokeOpacity="0.35" strokeWidth="1.2" />
      <rect x="9" y="20" width="3" height="12" rx="1" fill="white" />
      <rect x="28" y="20" width="3" height="12" rx="1" fill="white" />
      <rect x="16.5" y="23" width="7" height="9" rx="1.2" fill="white" />
      <rect x="7" y="31" width="26" height="2.5" rx="1.25" fill="white" />
    </svg>
  );
}

/** Full logo tile: brand-blue rounded square with the mark. */
export function CarsiLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Çarşı logosu" role="img">
      <rect width="40" height="40" rx="10" fill="#175ac5" />
      <g transform="translate(4 4) scale(0.8)">
        <path
          d="M7 9.5a1.5 1.5 0 0 1 1.5-1.5h23a1.5 1.5 0 0 1 1.5 1.5V15a3.25 3.25 0 0 1-6.5 0 3.25 3.25 0 0 1-6.5 0 3.25 3.25 0 0 1-6.5 0A3.25 3.25 0 0 1 7 15z"
          fill="white"
        />
        <path d="M13.5 9v6M20 9v6M26.5 9v6" stroke="#175ac5" strokeOpacity="0.35" strokeWidth="1.2" />
        <rect x="9" y="20" width="3" height="12" rx="1" fill="white" />
        <rect x="28" y="20" width="3" height="12" rx="1" fill="white" />
        <rect x="16.5" y="23" width="7" height="9" rx="1.2" fill="white" />
        <rect x="7" y="31" width="26" height="2.5" rx="1.25" fill="white" />
      </g>
    </svg>
  );
}
