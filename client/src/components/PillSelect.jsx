/** The rounded dropdown beside a page title. The label is for screen readers. */
export default function PillSelect({ id, label, value, onChange, options, className = '' }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`min-w-0 truncate rounded-full border border-outline bg-surface-container-lowest pl-gutter-md pr-10 py-gutter-sm font-label text-[16px] lg:text-label-lg text-on-card focus:border-primary focus:ring-primary min-h-[44px] ${className}`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </>
  );
}
