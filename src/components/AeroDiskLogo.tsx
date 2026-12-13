interface Props {
  size?: number;
  className?: string;
}

export function AeroDiskLogo({ size = 20, className = '' }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="aerodisk-bg" x1="16" y1="2" x2="16" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E40AF" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7"
        fill="url(#aerodisk-bg)"
        stroke="white"
        strokeOpacity="0.16"
        strokeWidth="0.75"
      />
      <circle cx="16" cy="16" r="9.5" stroke="white" strokeOpacity="0.14" strokeWidth="2.6" />
      <path
        d="M19.2 7.1A9.5 9.5 0 0 1 18.5 25.2"
        stroke="#38BDF8"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M14.3 25.3A9.5 9.5 0 0 1 6.5 16.8"
        stroke="#F8FAFC"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M7.1 12.6A9.5 9.5 0 0 1 12.0 7.4"
        stroke="#34D399"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.6" fill="#F8FAFC" />
    </svg>
  );
}
