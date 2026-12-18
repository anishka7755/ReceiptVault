import { Link } from 'react-router-dom';

/** A yellow dot beside a number that includes entries still waiting in Review. */
export function ReviewDot({ when = true, label = 'Includes entries to review', onDark = false }) {
  if (!when) return null;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-block w-[9px] h-[9px] rounded-full shrink-0 align-middle ${
        onDark ? 'bg-review-badge' : 'bg-review-dot'
      }`}
    />
  );
}

/** Says what the dots mean. Shown only where there is one. */
export function ReviewDotKey({ when }) {
  if (!when) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-gutter-sm font-body text-body-md text-on-surface-variant">
      <ReviewDot label="Yellow dot" />
      Includes entries you have not reviewed yet.
      <Link
        to="/app/review"
        className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px] lg:min-h-0"
      >
        Open Review
      </Link>
    </p>
  );
}

export const isPending = (item) => Number(item?.pending) > 0;
