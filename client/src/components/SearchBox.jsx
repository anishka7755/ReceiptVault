import { useState } from 'react';

/** The search input with a clear button and, while empty, the recent searches. */
export default function SearchBox({ inputRef, value, onChange, onCommit, recent, onPickRecent }) {
  const [open, setOpen] = useState(false);
  const showRecent = open && value === '' && recent.length > 0;

  function handleKeyDown(e) {
    if (e.key === 'Enter') onCommit();
    if (e.key === 'Escape') {
      // Keep the typed words: the browser would otherwise clear a search box on Escape.
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div
      className="relative"
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setOpen(false);
        onCommit();
      }}
    >
      <input
        id="search-expenses"
        ref={inputRef}
        type="search"
        value={value}
        maxLength={200}
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Try: chai, 450, last week"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-full rounded-full border border-outline bg-surface pl-gutter-md pr-12 py-gutter-xs font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px] lg:min-h-[40px] [&::-webkit-search-cancel-button]:hidden"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('', { now: true });
            inputRef.current?.focus();
          }}
          className="absolute right-0 inset-y-0 w-11 inline-flex items-center justify-center rounded-full text-on-surface-variant hover:text-on-surface"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            close
          </span>
        </button>
      )}
      {showRecent && (
        <div className="absolute z-20 top-full inset-x-0 mt-gutter-xs bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-sm flex flex-col">
          <span className="px-gutter-sm py-gutter-xs font-label text-label-sm text-on-surface-variant">
            Recent searches
          </span>
          {recent.map((search) => (
            <button
              key={search}
              type="button"
              onClick={() => {
                onPickRecent(search);
                setOpen(false);
              }}
              className="flex items-center gap-gutter-sm rounded-lg px-gutter-sm py-gutter-xs font-body text-body-md text-left text-on-card hover:bg-surface-container min-h-[44px]"
            >
              <span
                className="material-symbols-outlined text-title-sm text-on-surface-variant shrink-0"
                aria-hidden="true"
              >
                history
              </span>
              <span className="truncate">{search}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
