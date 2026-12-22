/**
 * The hero light, after Minta: one warm beam crossing the dark. Here it passes through the
 * mouth of an underpass, the arch from the Underpass mark, lighting the arch where it
 * crosses and fading out on the far side.
 */
export function Beam({ className }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none overflow-hidden ${className ?? ""}`}>
      {/*
       * The underpass and its beam share one box, so the beam always crosses the arch at its
       * apex (y = 80 of the 640-high drawing). On phones the arch is drawn wider than the
       * screen, so its legs frame the headline instead of shrinking behind it.
       */}
      <div className="absolute bottom-[-6%] left-1/2 aspect-[800/640] w-[200vw] -translate-x-1/2 sm:w-[min(64rem,115svh)]">
        <svg viewBox="0 0 800 640" className="absolute inset-0 size-full">
          <defs>
            <linearGradient id="lp-arch" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff1df" stopOpacity="0.55" />
              <stop offset="0.35" stopColor="#f4a46a" stopOpacity="0.22" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lp-arch-in" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.14" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="lp-mouth" cx="0.5" cy="0.15" r="0.75">
              <stop offset="0" stopColor="#1a0d06" />
              <stop offset="0.6" stopColor="#050302" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d="M150 640 V330 A250 250 0 0 1 650 330 V640 Z" fill="url(#lp-mouth)" />
          <path
            d="M150 640 V330 A250 250 0 0 1 650 330 V640"
            fill="none"
            stroke="url(#lp-arch)"
            strokeWidth="1.4"
          />
          <path
            d="M196 640 V336 A204 204 0 0 1 604 336 V640"
            fill="none"
            stroke="url(#lp-arch-in)"
            strokeWidth="1"
          />
        </svg>

        {/* the beam: haze, glow and core, through the apex */}
        <div className="lp-beam lp-breathe" style={{ top: "12.5%" }}>
          <div className="lp-beam-haze absolute top-1/2 w-full -translate-y-1/2" />
          <div className="lp-beam-glow absolute top-1/2 w-full -translate-y-1/2" />
          <div className="lp-beam-core absolute top-1/2 w-full -translate-y-1/2" />
        </div>

        {/* a soft pool of light where the beam meets the arch */}
        <div className="absolute top-[12.5%] left-1/2 size-[34rem] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_170_110/0.16),transparent)] blur-2xl" />
      </div>

      {/* the floor fades everything into black */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black via-black/80 to-transparent" />
    </div>
  );
}
