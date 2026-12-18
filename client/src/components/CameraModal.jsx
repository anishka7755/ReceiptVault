import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';

const ERRORS = {
  NotAllowedError: 'The camera is blocked. Allow it in your browser settings, or choose a photo instead.',
  NotFoundError: 'No camera was found. Choose a photo instead.',
  NotReadableError: 'Another app is using the camera. Close it and try again.',
};

/** Takes a photo with the computer's camera. Phones use their own camera app instead. */
export default function CameraModal({ onClose, onPhoto }) {
  const videoRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream;
    let closed = false;
    const request = navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
      : Promise.reject(new DOMException('', 'NotFoundError'));
    const turnOff = () => stream?.getTracks().forEach((track) => track.stop());

    request
      .then((result) => {
        stream = result;
        if (closed) turnOff();
        else videoRef.current.srcObject = stream;
      })
      .catch((err) => {
        if (!closed) setError(ERRORS[err.name] ?? 'The camera could not start. Choose a photo instead.');
      });
    return () => {
      closed = true;
      turnOff();
    };
  }, []);

  function handleCapture() {
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => onPhoto(new File([blob], `receipt-${Date.now()}.jpg`, { type: 'image/jpeg' })),
      'image/jpeg',
      0.92,
    );
  }

  return (
    <Modal title="Take a photo" subtitle="Hold the whole receipt in view." size="max-w-2xl" onClose={onClose}>
      {error ? (
        <p role="alert" className="font-body text-body-md text-on-surface-variant">
          {error}
        </p>
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Camera preview"
          onLoadedData={() => setReady(true)}
          className="w-full max-h-[60dvh] object-contain rounded-xl bg-sidebar"
        />
      )}
      <div className="flex flex-wrap justify-end gap-gutter-sm">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-surface-container"
        >
          Cancel
        </button>
        {!error && (
          <button
            type="button"
            disabled={!ready}
            onClick={handleCapture}
            className="rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-lime-hover disabled:opacity-60"
          >
            Take photo
          </button>
        )}
      </div>
    </Modal>
  );
}
