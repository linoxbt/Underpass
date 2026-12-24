import { useId } from "react";

/**
 * The Underpass mark, on an ink tile so it reads the same on paper and on the ink band.
 * Above the surface, an arch from lilac (public BNB Chain) to white. Below it, its
 * reflection in lime (shielded Zcash), fading out. Read together, the arch and its
 * reflection spell the U of Underpass. The orange dot is the transfer, at the one point
 * where both sides meet.
 */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      role="img"
      aria-label="Underpass"
    >
      <defs>
        <linearGradient
          id={`${id}-arch`}
          x1="12"
          y1="0"
          x2="52"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#E9C1FF" />
          <stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient
          id={`${id}-sink`}
          x1="0"
          y1="42"
          x2="0"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#BAF24A" />
          <stop offset="1" stopColor="#BAF24A" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0A0A0A" />
      {/* the arch, above the surface */}
      <path
        d="M15 37V28C15 18.6 22.6 11 32 11S49 18.6 49 28V37"
        stroke={`url(#${id}-arch)`}
        strokeWidth="6.5"
      />
      {/* the surface */}
      <path d="M8 39.5H56" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.25" />
      {/* the reflection: the shielded path, below */}
      <path
        d="M15 42.5V45C15 50 22.6 55 32 55S49 50 49 45V42.5"
        stroke={`url(#${id}-sink)`}
        strokeWidth="6.5"
      />
      {/* the transfer */}
      <circle cx="32" cy="39.5" r="3.6" fill="#FF5C16" />
    </svg>
  );
}

/** "Underpass" set in the display face, condensed and heavy, the way the headlines are. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`font-display text-[1.6rem] leading-none font-extrabold tracking-[-0.01em] ${className ?? ""}`}
    >
      Underpass
    </span>
  );
}

export function Logo({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark size={size} />
      <Wordmark />
    </span>
  );
}
