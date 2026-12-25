/** Small chain marks for the bridge card. Drawn here, so nothing is fetched from a CDN. */
export function BnbIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#0a0a0b" />
      <g fill="#F3BA2F">
        <path d="M16 7.6l2.4 2.4-2.4 2.4-2.4-2.4z" />
        <path d="M11.2 12.4l2.4 2.4-2.4 2.4-2.4-2.4zM20.8 12.4l2.4 2.4-2.4 2.4-2.4-2.4z" />
        <path d="M16 12.6l3.4 3.4-3.4 3.4-3.4-3.4z" />
        <path d="M16 19.6l2.4 2.4-2.4 2.4-2.4-2.4z" />
      </g>
    </svg>
  );
}

export function ZecIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#F4B728" />
      <path
        d="M15 6.5h2v2.6h4.4v2.6l-6.2 8.1h6.2v3.1H17v2.6h-2v-2.6h-4.4v-2.6l6.2-8.1h-6.2v-3.1H15z"
        fill="#0a0a0b"
      />
    </svg>
  );
}
