import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch, mapClientError } from './api.js';
import { toWav } from './wav.js';

const MAX_SECONDS = 120;
const LEVEL_COUNT = 40;
const LEVEL_EVERY_MS = 80;

const ERRORS = {
  NotAllowedError: 'The microphone is blocked. Allow it in your browser settings, or type instead.',
  NotFoundError: 'No microphone was found. Plug one in, or type instead.',
  NotReadableError: 'Another app is using the microphone. Close it and try again.',
};
const NO_SPEECH = 'I could not hear any words. Check that the right microphone is on, then try again.';

const isSupported = () =>
  typeof window !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.AudioContext);

/**
 * Records a voice note and turns it into text. The audio is sent once and never stored.
 * status: 'idle' | 'starting' | 'recording' | 'writing'
 */
export function useRecorder(onTranscript) {
  const [status, setStatus] = useState('idle');
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState([]);
  const [hint, setHint] = useState('');
  const session = useRef(null);
  const emit = useRef(onTranscript);
  emit.current = onTranscript;

  /** Turns the microphone off. Safe to call at any time. */
  const release = useCallback(() => {
    const current = session.current;
    session.current = null;
    if (!current) return;
    clearInterval(current.timer);
    current.request?.abort();
    current.stream?.getTracks().forEach((track) => track.stop());
    current.context?.close().catch(() => {});
  }, []);

  const cancel = useCallback(() => {
    release();
    setStatus('idle');
  }, [release]);

  useEffect(() => release, [release]);

  const finish = useCallback(async () => {
    const current = session.current;
    if (!current?.recorder || current.recorder.state === 'inactive') return;
    setStatus('writing');
    clearInterval(current.timer);
    const isCurrent = () => session.current === current;
    try {
      const recorded = new Promise((resolve) => {
        current.recorder.onstop = () => resolve(new Blob(current.chunks));
      });
      current.recorder.stop();
      const blob = await recorded;
      current.stream.getTracks().forEach((track) => track.stop());
      const wav = await toWav(await current.context.decodeAudioData(await blob.arrayBuffer()));
      if (!isCurrent()) return;

      const body = new FormData();
      body.append('audio', wav, 'voice.wav');
      current.request = new AbortController();
      const { transcript } = await apiFetch('/intake/transcribe', {
        method: 'POST',
        body,
        signal: current.request.signal,
      });
      if (!isCurrent()) return;
      if (transcript) emit.current(transcript);
      else setHint(NO_SPEECH);
    } catch (err) {
      if (!isCurrent()) return;
      setHint(
        err instanceof ApiError || err instanceof TypeError
          ? mapClientError(err)
          : 'That recording could not be read. Please try again.',
      );
    }
    if (isCurrent()) cancel();
  }, [cancel]);

  const start = useCallback(async () => {
    release();
    const current = { chunks: [] };
    session.current = current;
    setHint('');
    setSeconds(0);
    setLevels([]);
    setStatus('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      current.stream = stream;
      if (session.current !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const context = new AudioContext();
      current.context = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);

      const recorder = new MediaRecorder(stream);
      current.recorder = recorder;
      recorder.ondataavailable = (e) => e.data.size > 0 && current.chunks.push(e.data);
      recorder.start(1000);

      const startedAt = Date.now();
      current.timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const loudest = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        setLevels((prev) => [...prev, Math.min(1, loudest * 1.8)].slice(-LEVEL_COUNT));
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) finish();
      }, LEVEL_EVERY_MS);
      setStatus('recording');
    } catch (err) {
      if (session.current !== current) return;
      setHint(ERRORS[err.name] ?? 'The microphone could not start. Try again, or type instead.');
      cancel();
    }
  }, [cancel, finish, release]);

  return { supported: isSupported(), status, seconds, levels, hint, start, finish, cancel };
}
