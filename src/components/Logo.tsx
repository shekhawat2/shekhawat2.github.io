export default function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      {...(className ? { className } : { width: size, height: size })}
      viewBox="0 0 36 36"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="RajNiyam home"
    >
      <defs>
        <linearGradient id="logo-bg" x1="5" y1="5" x2="31" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#263b30" />
          <stop offset="0.55" stopColor="#496d58" />
          <stop offset="1" stopColor="#708675" />
        </linearGradient>
      </defs>

      {/* Round badge */}
      <circle cx="18" cy="18" r="16" fill="url(#logo-bg)" />
      <circle cx="18" cy="18" r="15.25" stroke="white" strokeOpacity="0.16" strokeWidth="0.9" />

      {/* RajNiyam monogram */}
      <text
        x="18"
        y="23.3"
        textAnchor="middle"
        fill="#f6f1e6"
        fontSize="20"
        fontWeight="700"
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        R
      </text>

      {/* Subtle accent */}
      <circle cx="26.6" cy="26.6" r="1.8" fill="#d6c397" />
    </svg>
  );
}
