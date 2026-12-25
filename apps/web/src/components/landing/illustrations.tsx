import { useId, type ReactNode } from "react";

/** Soft, object-like drawings for the landing's cards. Gradient ids are per drawing. */
type Paint = Record<"shadow" | "body" | "side" | "dark" | "orange", string>;

function Drawing({
  children,
  view = "0 0 240 170",
  shadow = [120, 150, 70],
}: {
  children: (p: Paint) => ReactNode;
  view?: string;
  shadow?: [number, number, number];
}) {
  const id = useId();
  const u = (n: string) => `url(#${id}${n})`;
  const p: Paint = {
    shadow: u("shadow"),
    body: u("body"),
    side: u("side"),
    dark: u("dark"),
    orange: u("orange"),
  };
  const [cx, cy, rx] = shadow;
  return (
    <svg aria-hidden viewBox={view} className="size-full">
      <defs>
        <radialGradient id={`${id}shadow`}>
          <stop offset="0%" stopColor="#0A0A0B" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#0A0A0B" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E6E6EA" />
        </linearGradient>
        <linearGradient id={`${id}side`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#D9D9DE" />
          <stop offset="100%" stopColor="#C9C9CF" />
        </linearGradient>
        <linearGradient id={`${id}dark`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3A3A40" />
          <stop offset="100%" stopColor="#0A0A0B" />
        </linearGradient>
        <linearGradient id={`${id}orange`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFB45C" />
          <stop offset="100%" stopColor="#E07C06" />
        </linearGradient>
      </defs>
      <ellipse cx={cx} cy={cy} rx={rx} ry={9} fill={p.shadow} />
      {children(p)}
    </svg>
  );
}

const ZEC = "M-1 -7.4h2v2h3.4v2l-4.8 6.4h4.8v2.4H1v2h-2v-2h-3.4v-2l4.8-6.4h-4.8v-2.4H-1z";

/** Keep: a safe with a Zcash coin on its dial. */
export function KeepDrawing() {
  return (
    <Drawing>
      {(p) => (
        <>
          <rect x="62" y="38" width="116" height="104" rx="18" fill={p.side} />
          <rect x="58" y="32" width="116" height="104" rx="18" fill={p.dark} />
          <rect
            x="66"
            y="40"
            width="100"
            height="88"
            rx="12"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.08"
          />
          <circle cx="116" cy="84" r="30" fill="#1C1C20" stroke="#FFFFFF" strokeOpacity="0.12" />
          {Array.from({ length: 24 }, (_, i) => {
            const a = (i / 24) * Math.PI * 2;
            const at = (r: number, f: (n: number) => number, c: number) =>
              (c + f(a) * r).toFixed(2);
            return (
              <line
                key={i}
                x1={at(24, Math.cos, 116)}
                y1={at(24, Math.sin, 84)}
                x2={at(28, Math.cos, 116)}
                y2={at(28, Math.sin, 84)}
                stroke="#FFFFFF"
                strokeOpacity={i % 6 === 0 ? 0.5 : 0.15}
              />
            );
          })}
          <circle cx="116" cy="84" r="15" fill={p.orange} />
          <path d={ZEC} transform="translate(116 84)" fill="#fff" />
          <rect x="160" y="70" width="6" height="28" rx="3" fill="#FFFFFF" fillOpacity="0.15" />
        </>
      )}
    </Drawing>
  );
}

/** Spend: one coin above, three receipts below it. */
export function SpendDrawing() {
  return (
    <Drawing shadow={[120, 152, 80]}>
      {(p) => (
        <>
          <g stroke="#C4C6CC" strokeWidth="2" strokeDasharray="3 5" fill="none">
            <path d="M120 54 Q66 62 62 92" />
            <path d="M120 54 V92" />
            <path d="M120 54 Q174 62 178 92" />
          </g>
          <circle cx="120" cy="42" r="21" fill={p.orange} />
          <path d={ZEC} transform="translate(120 42) scale(1.35)" fill="#fff" />
          {[62, 120, 178].map((x, i) => (
            <g key={x}>
              <rect x={x - 22} y="96" width="44" height="50" rx="8" fill={p.side} />
              <rect
                x={x - 22}
                y="92"
                width="44"
                height="50"
                rx="8"
                fill={i === 1 ? p.dark : p.body}
                stroke="#E2E2E6"
              />
              <rect
                x={x - 13}
                y="103"
                width="18"
                height="4"
                rx="2"
                fill={i === 1 ? "#FFFFFF" : "#0A0A0B"}
              />
              <rect x={x - 13} y="112" width="26" height="3.5" rx="1.75" fill="#B9BBC2" />
              <path
                d={`M${String(x - 6)} 126 l4 4 l8 -8`}
                stroke="#F7931A"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}
        </>
      )}
    </Drawing>
  );
}

/** Bring back: the tunnel, with a coin on its way out. */
export function BringBackDrawing() {
  return (
    <Drawing>
      {(p) => (
        <>
          <path d="M52 142 V92 a68 60 0 0 1 136 0 V142z" fill={p.side} />
          <path d="M46 138 V88 a68 60 0 0 1 136 0 V138z" fill={p.body} stroke="#E2E2E6" />
          <path d="M72 138 V92 a42 38 0 0 1 84 0 V138z" fill={p.dark} />
          <path
            d="M114 78 V104"
            stroke="#FFFFFF"
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeDasharray="6 7"
          />
          <circle cx="150" cy="122" r="22" fill={p.orange} />
          <path
            d="M141 122 h17 M151 114 l8 8 l-8 8"
            stroke="#fff"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </Drawing>
  );
}

/** Trace: a lens over the crowd, with nothing marked in it. */
export function TraceDrawing() {
  return (
    <Drawing>
      {(p) => (
        <>
          {Array.from({ length: 45 }, (_, i) => (
            <circle
              key={i}
              cx={52 + (i % 9) * 17}
              cy={38 + Math.floor(i / 9) * 20}
              r="4.5"
              fill="#D6D6DB"
            />
          ))}
          <path d="M146 106 L176 138" stroke={p.dark} strokeWidth="15" strokeLinecap="round" />
          <circle cx="118" cy="78" r="42" fill={p.body} fillOpacity="0.92" />
          {[
            [100, 68],
            [118, 62],
            [136, 70],
            [104, 88],
            [124, 82],
            [118, 100],
          ].map(([x, y]) => (
            <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="6" fill={p.orange} />
          ))}
          <circle cx="118" cy="78" r="42" fill="none" stroke={p.dark} strokeWidth="9" />
        </>
      )}
    </Drawing>
  );
}

const SMALL = { view: "0 0 240 150", shadow: [120, 132, 56] as [number, number, number] };

/** Hidden: a closed padlock. */
export function LockDrawing() {
  return (
    <Drawing {...SMALL}>
      {(p) => (
        <>
          <path
            d="M96 64 v-14 a24 24 0 0 1 48 0 v14"
            fill="none"
            stroke={p.side}
            strokeWidth="12"
          />
          <rect x="82" y="60" width="76" height="64" rx="14" fill={p.dark} />
          <circle cx="120" cy="88" r="8" fill={p.orange} />
          <rect x="117" y="92" width="6" height="16" rx="3" fill="#E07C06" />
        </>
      )}
    </Drawing>
  );
}

/** Public: a block chain in the open. */
export function ChainDrawing() {
  return (
    <Drawing {...SMALL}>
      {(p) => (
        <>
          <path d="M70 80 H170" stroke="#C4C6CC" strokeWidth="6" />
          {[62, 120, 178].map((x, i) => (
            <g key={x}>
              <rect x={x - 22} y="62" width="44" height="44" rx="10" fill={p.side} />
              <rect
                x={x - 22}
                y="57"
                width="44"
                height="44"
                rx="10"
                fill={i === 1 ? p.orange : p.body}
                stroke="#E2E2E6"
              />
              <rect
                x={x - 11}
                y="70"
                width="22"
                height="4"
                rx="2"
                fill={i === 1 ? "#fff" : "#0A0A0B"}
              />
              <rect
                x={x - 11}
                y="80"
                width="14"
                height="4"
                rx="2"
                fill={i === 1 ? "#fff" : "#B9BBC2"}
              />
            </g>
          ))}
        </>
      )}
    </Drawing>
  );
}

/** Services: an eye. */
export function EyeDrawing() {
  return (
    <Drawing {...SMALL}>
      {(p) => (
        <>
          <path d="M58 82 Q120 18 182 82 Q120 146 58 82z" fill={p.side} />
          <path d="M58 77 Q120 13 182 77 Q120 141 58 77z" fill={p.body} stroke="#E2E2E6" />
          <circle cx="120" cy="77" r="25" fill={p.dark} />
          <circle cx="120" cy="77" r="11" fill={p.orange} />
          <circle cx="129" cy="68" r="4" fill="#fff" />
        </>
      )}
    </Drawing>
  );
}
