const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Takes the place of the text box while a voice note is recorded and written down. */
export default function VoiceBar({ recorder }) {
  const { status, seconds, levels, finish, cancel } = recorder;
  const isRecording = status === 'recording';
  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex items-center gap-gutter-md rounded-xl bg-sidebar text-on-sidebar px-gutter-md min-h-[56px]">
        <span role="status" className="font-label text-label-lg shrink-0">
          {isRecording ? 'Listening' : status === 'writing' ? 'Writing it down' : 'Starting'}
        </span>
        {isRecording ? (
          <>
            {/* Real loudness, so it is clear whether the microphone hears anything */}
            <span
              data-testid="voice-levels"
              aria-hidden="true"
              className="flex-1 min-w-0 h-8 flex items-center justify-end gap-[3px] overflow-hidden"
            >
              {levels.map((level, i) => (
                <span
                  key={i}
                  className="w-[3px] shrink-0 rounded-full bg-lime-accent"
                  style={{ height: `${Math.max(10, level * 100)}%` }}
                />
              ))}
            </span>
            <span className="font-label text-label-lg tabular-nums shrink-0">{clock(seconds)}</span>
          </>
        ) : (
          <span className="flex items-center gap-gutter-xs" aria-hidden="true">
            <span className="rv-dot-1 w-2 h-2 rounded-full bg-lime-accent" />
            <span className="rv-dot-2 w-2 h-2 rounded-full bg-lime-accent" />
            <span className="rv-dot-3 w-2 h-2 rounded-full bg-lime-accent" />
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-gutter-sm">
        <p className="font-body text-body-md text-on-surface-variant">
          {isRecording ? 'Say one or more expenses, then press Done.' : ''}
        </p>
        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={cancel}
            className="rounded-full border border-outline px-gutter-md py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-surface-container"
          >
            Cancel
          </button>
          {isRecording && (
            <button
              type="button"
              onClick={finish}
              className="rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-lime-hover"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
