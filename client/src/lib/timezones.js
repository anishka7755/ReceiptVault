function offsetOf(timeZone) {
  const part = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName');
  return (part?.value ?? '').replace('GMT', 'UTC');
}

/** "Asia/Kolkata (IST, UTC+5:30)", as in the design. Other zones have no short name. */
function labelOf(timeZone) {
  const shortName = timeZone === 'Asia/Kolkata' ? 'IST, ' : '';
  return `${timeZone.replaceAll('_', ' ')} (${shortName}${offsetOf(timeZone)})`;
}

/** Every timezone the browser knows, always with the current one. */
export function timezoneOptions(current) {
  // Some browsers still list India under its old name
  const known = (Intl.supportedValuesOf?.('timeZone') ?? []).map((zone) =>
    zone === 'Asia/Calcutta' ? 'Asia/Kolkata' : zone,
  );
  return [...new Set([current, 'Asia/Kolkata', ...known])]
    .filter(Boolean)
    .sort()
    .map((value) => ({ value, label: labelOf(value) }));
}
