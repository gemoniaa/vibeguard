export const Mark = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="mark">
    <path d="M50 6 88 20 82 62 50 94 18 62 12 20Z" /><path d="M33 50 46 63 69 36" />
  </svg>
);
