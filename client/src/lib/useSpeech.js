import { useCallback, useEffect, useRef, useState } from 'react';

const SILENCE_LIMIT_MS = 60000;
const RESTART_DELAY_MS = 250;

const HINTS = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type instead.',
  'service-not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type instead.',
  'audio-capture': 'No microphone was found. You can type instead.',
  network: 'Voice needs an internet connection. Try again, or type instead.',
};
const QUIET_HINT = 'Stopped listening because it was quiet. Press Speak to carry on.';

function getRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const join = (...parts) =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');

/**
 * Keeps listening until stop() is called. Browsers end speech recognition after every pause
 * or after about a minute, so it is started again each time and the words are kept.
 */
export function useSpeech(onText) {
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState('');
  const wanted = useRef(false);
  const recognition = useRef(null);
  const timer = useRef(null);
  const text = useRef('');
  const lastHeard = useRef(0);
  const emit = useRef(onText);
  emit.current = onText;

  const stop = useCallback((message = '') => {
    wanted.current = false;
    clearTimeout(timer.current);
    recognition.current?.stop();
    setListening(false);
    setHint(message);
  }, []);

  const listen = useCallback(() => {
    const Recognition = getRecognition();
    const session = new Recognition();
    const before = text.current;
    session.lang = 'en-IN';
    session.interimResults = true;
    // Android repeats earlier words in continuous mode, so it gets one phrase per session
    session.continuous = !/Android/i.test(navigator.userAgent);

    session.onresult = (event) => {
      if (recognition.current !== session || !wanted.current) return;
      lastHeard.current = Date.now();
      text.current = join(before, ...Array.from(event.results, (result) => result[0].transcript));
      emit.current(text.current);
    };
    session.onerror = (event) => {
      if (HINTS[event.error]) stop(HINTS[event.error]);
    };
    session.onend = () => {
      if (recognition.current !== session || !wanted.current) return;
      if (Date.now() - lastHeard.current > SILENCE_LIMIT_MS) {
        stop(QUIET_HINT);
        return;
      }
      timer.current = setTimeout(listen, RESTART_DELAY_MS);
    };

    recognition.current = session;
    try {
      session.start();
    } catch {
      stop('Voice could not start. Try again, or type instead.');
    }
  }, [stop]);

  const start = useCallback(
    (currentText) => {
      text.current = currentText;
      lastHeard.current = Date.now();
      wanted.current = true;
      setHint('');
      setListening(true);
      listen();
    },
    [listen],
  );

  useEffect(() => () => stop(), [stop]);

  return { supported: Boolean(getRecognition()), listening, hint, start, stop };
}
