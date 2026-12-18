const HEADER_BYTES = 44;
const FRAME_SAMPLES = 800; // 50 ms at 16 kHz
const QUIET = 0.012;
const MIN_LOUD_FRAMES = 4;

/**
 * True if a 16-bit mono WAV holds at least a fifth of a second of sound.
 * Models invent words when they are given silence, so silence never reaches them.
 */
export function hasSpeech(wav) {
  let loudFrames = 0;
  const frameBytes = FRAME_SAMPLES * 2;
  for (let at = HEADER_BYTES; at + frameBytes <= wav.length; at += frameBytes) {
    let sum = 0;
    for (let i = 0; i < frameBytes; i += 2) sum += (wav.readInt16LE(at + i) / 32768) ** 2;
    if (Math.sqrt(sum / FRAME_SAMPLES) > QUIET) loudFrames += 1;
    if (loudFrames >= MIN_LOUD_FRAMES) return true;
  }
  return false;
}
