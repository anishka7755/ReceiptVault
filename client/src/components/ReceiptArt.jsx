const ITEMS = [
  ['Masala Dosa × 3', '₹270'],
  ['Filter Coffee × 3', '₹180'],
];

/** An example paper bill. Drawn in markup, so it stays sharp and reads as text. */
export function PaperReceipt({ className = '' }) {
  return (
    <div className={`drop-shadow-[0_24px_32px_rgba(0,0,0,0.35)] ${className}`}>
      <div className="rv-torn bg-white text-on-card px-gutter-lg pt-gutter-lg pb-gutter-xl flex flex-col gap-[12px]">
        <div className="flex flex-col items-center text-center">
          <span className="font-display font-semibold text-[22px] leading-7 tracking-[-0.01em]">
            Tiffin House
          </span>
          <span className="font-body text-label-sm text-on-surface-variant">
            26 Nov 2026, 8:42 PM
          </span>
        </div>
        <div className="rv-perforation" />
        {ITEMS.map(([name, price]) => (
          <div key={name} className="flex justify-between gap-gutter-md font-body text-body-md">
            <span>{name}</span>
            <span className="tabular-nums">{price}</span>
          </div>
        ))}
        <div className="rv-perforation" />
        <div className="flex justify-between items-baseline">
          <span className="font-label text-label-lg">Total</span>
          <span className="font-headline text-title-lg tabular-nums">₹450</span>
        </div>
        <span className="font-body text-label-sm text-on-surface-variant">Paid by UPI</span>
      </div>
    </div>
  );
}

/** What the app makes of that bill. */
export function RecordedCard({ className = '' }) {
  return (
    <div
      className={`rounded-xl bg-surface-container-lowest text-on-card shadow-raised p-gutter-md flex items-center gap-[12px] ${className}`}
    >
      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-success-container text-on-success-container shrink-0">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
          check
        </span>
      </span>
      <span className="flex flex-col min-w-0">
        <span className="font-label text-label-lg">₹450 at Tiffin House</span>
        <span className="font-body text-body-md text-on-surface-variant">
          Food · 26 Nov · Bill saved
        </span>
      </span>
    </div>
  );
}
