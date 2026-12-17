import { useId } from "react";

/**
 * The Underpass mark. Above the surface, an arch crossing from violet (public BNB Chain)
 * to teal (shielded Zcash). Below it, the arch's reflection: the same path, barely
 * visible. Read together, the arch and its reflection spell the U of Underpass. The
 * ember dot is the transfer, at the one point where both sides meet.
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
          <stop offset="0" stopColor="#C1A6CC" />
          <stop offset="0.5" stopColor="#8A86B4" />
          <stop offset="1" stopColor="#53AEA8" />
        </linearGradient>
        <linearGradient
          id={`${id}-sink`}
          x1="0"
          y1="40"
          x2="0"
          y2="62"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#53AEA8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#53AEA8" stopOpacity="0" />
        </linearGradient>
        <radialGradient
          id={`${id}-dot`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(32 39) scale(7)"
        >
          <stop offset="0" stopColor="#F49C43" stopOpacity="0.65" />
          <stop offset="1" stopColor="#F49C43" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* the arch, above the surface */}
      <path
        d="M13 39V27.5C13 17 21.5 8.5 32 8.5S51 17 51 27.5V39"
        stroke={`url(#${id}-arch)`}
        strokeWidth="6"
      />
      {/* inner arch: the passage */}
      <path
        d="M22 39V29C22 23.5 26.5 19 32 19S42 23.5 42 29V39"
        stroke={`url(#${id}-arch)`}
        strokeWidth="2"
        strokeOpacity="0.55"
      />
      {/* the surface */}
      <path d="M5 39H59" stroke="#FAFAFA" strokeOpacity="0.22" strokeWidth="1.25" />
      {/* the reflection: the shielded path, below */}
      <path
        d="M13 43V47C13 52.5 21.5 59 32 59S51 52.5 51 47V43"
        stroke={`url(#${id}-sink)`}
        strokeWidth="6"
      />
      {/* the transfer */}
      <circle cx="32" cy="39" r="7" fill={`url(#${id}-dot)`} />
      <circle cx="32" cy="39" r="2.75" fill="#F49C43" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={`font-display text-[1.15rem] font-semibold tracking-[-0.03em] ${className ?? ""}`}
    >
      underpass
    </span>
  );
}

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark size={size} />
      <Wordmark />
    </span>
  );
}
