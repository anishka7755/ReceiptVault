import { useCallback, useEffect, useRef, useState } from 'react';
import { RECEIPT_ACCEPT } from '../lib/receiptFile.js';
import CameraModal from './CameraModal.jsx';

const usesTouch = () => window.matchMedia('(pointer: coarse)').matches;

/** One Attach button with the three ways to add a receipt. */
export default function AttachMenu({ onFile }) {
  const [open, setOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const inputs = { camera: useRef(null), photo: useRef(null), file: useRef(null) };
  const closeCamera = useCallback(() => setCameraOpen(false), []);

  useEffect(() => {
    if (!open) return undefined;
    rootRef.current.querySelector('[role="menuitem"]')?.focus();
    function handlePointer(e) {
      if (!rootRef.current.contains(e.target)) setOpen(false);
    }
    function handleKey(e) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  function handleChange(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be chosen again
    if (file) onFile(file);
  }

  const options = [
    {
      icon: 'photo_camera',
      label: 'Take photo',
      // Phones open their camera app. Computers get a live preview.
      run: () => (usesTouch() ? inputs.camera.current.click() : setCameraOpen(true)),
    },
    { icon: 'photo_library', label: 'Choose from gallery', run: () => inputs.photo.current.click() },
    { icon: 'description', label: 'Choose a file or PDF', run: () => inputs.file.current.click() },
  ];

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-label="Attach receipt"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center justify-center gap-gutter-xs rounded-full px-[10px] sm:px-gutter-md py-gutter-sm font-label text-label-lg text-on-card min-h-[44px] hover:bg-surface-container-high"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          attach_file
        </span>
        <span className="whitespace-nowrap">
          Attach<span className="hidden sm:inline"> receipt</span>
        </span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Attach receipt"
          className="rv-pop origin-bottom-left absolute z-20 bottom-full left-0 mb-gutter-xs w-60 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-sm flex flex-col"
        >
          {options.map(({ icon, label, run }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                run();
              }}
              className="flex items-center gap-gutter-sm rounded-lg px-gutter-sm py-gutter-xs font-label text-label-lg text-left hover:bg-surface-container min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                {icon}
              </span>
              {label}
            </button>
          ))}
        </div>
      )}
      <input
        ref={inputs.camera}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take receipt photo"
        onChange={handleChange}
        className="hidden"
      />
      <input
        ref={inputs.photo}
        type="file"
        accept="image/*"
        aria-label="Choose receipt photo"
        onChange={handleChange}
        className="hidden"
      />
      <input
        ref={inputs.file}
        type="file"
        accept={RECEIPT_ACCEPT}
        aria-label="Choose receipt file"
        onChange={handleChange}
        className="hidden"
      />
      {cameraOpen && (
        <CameraModal
          onClose={closeCamera}
          onPhoto={(file) => {
            closeCamera();
            onFile(file);
          }}
        />
      )}
    </div>
  );
}
