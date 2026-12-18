/** A receipt with a torn edge, kept inside a vault-like tile. */
export function LogoMark({ className = 'w-8 h-8' }) {
  return (
    <svg viewBox="0 0 32 32" className={`${className} shrink-0`} aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-lime-accent" />
      <path
        d="M10 7.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z"
        className="fill-sidebar"
      />
      <path d="M13 12h6M13 15.5h6M13 19h3.5" className="stroke-lime-accent" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-[10px] ${className}`}>
      <LogoMark />
      <span className="font-display text-[21px] leading-7 tracking-[-0.015em] font-semibold">
        ReceiptVault
      </span>
    </span>
  );
}
