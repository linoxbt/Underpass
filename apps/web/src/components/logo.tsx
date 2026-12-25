/**
 * The Underpass mark: an arch in ink above the surface, and its reflection below in orange.
 * The public side on top, the shielded side underneath; read together they are a tunnel mouth.
 */
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      role="img"
      aria-label="Underpass"
    >
      <path d="M3 15a13 13 0 0 1 26 0h-7.5a5.5 5.5 0 0 0-11 0z" fill="currentColor" />
      <path d="M3 17a13 13 0 0 0 26 0h-7.5a5.5 5.5 0 0 1-11 0z" fill="#F7931A" />
    </svg>
  );
}

export function Logo({
  size = 22,
  compact = false,
  className,
}: {
  size?: number;
  /** On a phone, the mark alone: the header needs the room for the wallet buttons. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 text-fg ${className ?? ""}`}>
      <LogoMark size={size} />
      <span
        aria-hidden
        className={`text-[20px] leading-none font-semibold tracking-[-0.05em] ${compact ? "hidden sm:inline" : ""}`}
      >
        underpass
      </span>
    </span>
  );
}
