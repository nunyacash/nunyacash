/** nunya mark: a Ring with a redaction bar struck through it. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="7.5" />
      <rect x="4" y="26" width="56" height="12" rx="3" fill="#ff5b23" />
    </svg>
  );
}

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <>
      <Mark size={size} />
      <span>nunya<span style={{ color: "#ff5b23" }}>.</span></span>
    </>
  );
}
