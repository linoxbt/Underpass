/**
 * Hero illustration: the logo's arch at architectural scale. A transfer (ember) enters on
 * the public side, passes under the arch, and sinks below the surface into the shielded
 * reflection, where it fades out of sight. Pure SVG + SMIL, no JS.
 */
export function HeroArch({ className }: { className?: string }) {
  const cx = 360;
  const sy = 320; // the surface
  const legs = 48;
  const arch = (r: number) =>
    `M${String(cx - r)} ${String(sy)} V${String(sy - legs)} A${String(r)} ${String(r)} 0 0 1 ${String(cx + r)} ${String(sy - legs)} V${String(sy)}`;
  const sink = (r: number) =>
    `M${String(cx - r)} ${String(sy + 6)} V${String(sy + 18)} A${String(r)} ${String(r * 0.62)} 0 0 0 ${String(cx + r)} ${String(sy + 18)} V${String(sy + 6)}`;
  const route = `M-20 ${String(sy)} H${String(cx - 40)} C${String(cx)} ${String(sy)} ${String(cx + 10)} ${String(sy + 70)} ${String(cx + 90)} ${String(sy + 96)} S${String(cx + 260)} ${String(sy + 120)} 760 ${String(sy + 120)}`;
  return (
    <svg viewBox="0 0 720 520" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id="ha-arch" x1="150" y1="0" x2="570" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#C1A6CC" />
          <stop offset="0.5" stopColor="#8A86B4" />
          <stop offset="1" stopColor="#53AEA8" />
        </linearGradient>
        <linearGradient id="ha-sink" x1="0" y1={sy} x2="0" y2="470" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#53AEA8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#53AEA8" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id="ha-surface"
          x1="0"
          y1="0"
          x2="720"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#FAFAFA" stopOpacity="0" />
          <stop offset="0.15" stopColor="#FAFAFA" stopOpacity="0.3" />
          <stop offset="0.85" stopColor="#FAFAFA" stopOpacity="0.3" />
          <stop offset="1" stopColor="#FAFAFA" stopOpacity="0" />
        </linearGradient>
        <radialGradient
          id="ha-glow"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform={`translate(${String(cx)} ${String(sy)}) scale(230 130)`}
        >
          <stop offset="0" stopColor="#BA4D14" stopOpacity="0.38" />
          <stop offset="1" stopColor="#BA4D14" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx={cx} cy={sy} rx="250" ry="140" fill="url(#ha-glow)" />

      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={arch(210 - i * 40)}
          stroke="url(#ha-arch)"
          strokeWidth={i === 0 ? 14 : 1.25}
          strokeOpacity={i === 0 ? 1 : 0.55 - i * 0.12}
        />
      ))}

      <path d={sink(210)} stroke="url(#ha-sink)" strokeWidth="14" />
      <path d={sink(170)} stroke="url(#ha-sink)" strokeWidth="1.25" strokeOpacity="0.6" />

      <path d={`M0 ${String(sy)} H720`} stroke="url(#ha-surface)" strokeWidth="1.25" />
      {Array.from({ length: 11 }, (_, i) => (
        <path
          key={i}
          d={`M${String(10 + i * 70)} ${String(sy)} v6`}
          stroke="#FAFAFA"
          strokeOpacity="0.16"
        />
      ))}

      <path id="ha-route" d={route} stroke="none" />
      <circle r="16" fill="#F49C43" opacity="0.18">
        <animateMotion
          dur="7s"
          repeatCount="indefinite"
          keyPoints="0;1"
          keyTimes="0;1"
          calcMode="spline"
          keySplines="0.45 0 0.35 1"
        >
          <mpath href="#ha-route" />
        </animateMotion>
        <animate
          attributeName="opacity"
          values="0.2;0.2;0;0"
          keyTimes="0;0.5;0.62;1"
          dur="7s"
          repeatCount="indefinite"
        />
      </circle>
      <circle r="5.5" fill="#F49C43">
        <animateMotion
          dur="7s"
          repeatCount="indefinite"
          keyPoints="0;1"
          keyTimes="0;1"
          calcMode="spline"
          keySplines="0.45 0 0.35 1"
        >
          <mpath href="#ha-route" />
        </animateMotion>
        <animate
          attributeName="fill"
          values="#C1A6CC;#F49C43;#53AEA8;#53AEA8"
          keyTimes="0;0.42;0.56;1"
          dur="7s"
          repeatCount="indefinite"
        />
        <animate
          attributeName="opacity"
          values="0;1;1;0.12;0"
          keyTimes="0;0.06;0.5;0.72;1"
          dur="7s"
          repeatCount="indefinite"
        />
      </circle>

      <text x="8" y={sy - 14} className="fill-public-light font-mono text-[10px] tracking-[0.16em]">
        PUBLIC · BNB
      </text>
      <text
        x="712"
        y={sy + 26}
        textAnchor="end"
        className="fill-shield-light font-mono text-[10px] tracking-[0.16em]"
      >
        SHIELDED · ZEC
      </text>
    </svg>
  );
}
