export const MAX_NOTE_CHARS = 1000;

const squash = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The part of a message one expense came from, or the whole message.
 * The model picks the part, so it is used only if those words are really in the message.
 */
export function pickNotePart(note, sourceText) {
  if (!note || !sourceText?.trim()) return note;
  return squash(note).includes(squash(sourceText)) ? sourceText.trim() : note;
}
