import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import EditExpenseModal from '../components/EditExpenseModal.jsx';
import { ApiError, apiFetch, mapClientError } from '../lib/api.js';
import {
  downscaleReceiptImage,
  formatFileSize,
  validateReceiptFile,
} from '../lib/imageDownscale.js';
import { reasonLabel } from '../lib/reviewReasons.js';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[m - 1] || m} ${y}`;
}


function DuplicateEarlierModal({ duplicateOf, onClose }) {
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-sidebar/60 flex items-center justify-center sm:p-gutter-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="earlier-expense-title"
    >
      <div className="bg-surface-container-lowest text-on-card w-full h-full sm:h-auto sm:max-w-md sm:rounded-xl border border-outline-variant p-gutter-lg flex flex-col gap-gutter-md overflow-y-auto">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h2 id="earlier-expense-title" className="font-headline text-title-lg text-on-card">
            Earlier entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center rounded-lg border border-outline bg-surface-container-lowest text-on-card min-w-[44px] min-h-[44px] hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-gutter-sm bg-surface rounded-xl border border-outline-variant p-gutter-md">
          <div>
            <dt className="font-label text-label-sm text-on-surface-variant">Amount</dt>
            <dd className="font-title text-title-md text-on-surface tabular-nums">
              {duplicateOf?.amount ? `₹${duplicateOf.amount}` : '—'}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-on-surface-variant">Date</dt>
            <dd className="font-body text-body-md text-on-surface">
              {formatShortDate(duplicateOf?.expenseDate)}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-on-surface-variant">Place</dt>
            <dd className="font-body text-body-md text-on-surface break-words">
              {duplicateOf?.merchant || '—'}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-on-surface-variant">Category</dt>
            <dd className="font-body text-body-md text-on-surface">
              {duplicateOf?.category?.name || 'Uncategorized'}
            </dd>
          </div>
          {duplicateOf?.note && (
            <div className="col-span-2">
              <dt className="font-label text-label-sm text-on-surface-variant">Note</dt>
              <dd className="font-body text-body-md text-on-surface break-words">
                {duplicateOf.note}
              </dd>
            </div>
          )}
        </dl>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-sidebar text-on-sidebar px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:opacity-90"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AddExpensePage() {
  const location = useLocation();
  const [messages, setMessages] = useState(() => {
    const state = location.state;
    if (state?.quickAddReply) {
      const initial = [];
      if (state.quickAddNote) {
        initial.push({ id: 'user-quick-1', type: 'user-text', text: state.quickAddNote });
      }
      initial.push({ id: 'reply-quick-2', type: 'reply', reply: state.quickAddReply });
      return initial;
    }
    return [];
  });

  useEffect(() => {
    if (location.state?.quickAddReply && typeof window !== 'undefined') {
      window.history.replaceState({}, '');
    }
  }, [location.state]);
  const [inputText, setInputText] = useState('');
  const [attachedFile, setAttachedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [pendingLabel, setPendingLabel] = useState('Saving');
  const [composerError, setComposerError] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState('');
  const [categories, setCategories] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [viewingEarlier, setViewingEarlier] = useState(null);
  const [questionInputs, setQuestionInputs] = useState({});
  const [busyActionId, setBusyActionId] = useState(null);

  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const usedVoiceRef = useRef(false);
  const msgCounterRef = useRef(0);
  const streamEndRef = useRef(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    let cancelled = false;
    apiFetch('/categories')
      .then((data) => {
        if (!cancelled && Array.isArray(data?.categories)) {
          setCategories(data.categories);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop?.();
    };
  }, []);

  function nextId(prefix) {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  }

  function appendMessage(msg) {
    setMessages((prev) => [...prev, { id: nextId(msg.type), ...msg }]);
    setTimeout(() => {
      streamEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  }

  function updateMessageState(id, patch) {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    );
  }

  function handleSelectFile(file) {
    setComposerError('');
    const err = validateReceiptFile(file);
    if (err) {
      setComposerError(err);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    setAttachedFile(file);
    setPreviewUrl(url);
  }

  function handleRemoveFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAttachedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleDragOver(e) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e) {
    e.preventDefault();
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragging(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleSelectFile(file);
  }

  function handleSpeak() {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    setVoiceHint('');
    setComposerError('');
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event?.results?.[0]?.[0]?.transcript?.trim() || '';
      if (transcript) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        usedVoiceRef.current = true;
      }
      setIsListening(false);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event?.error === 'not-allowed') {
        setVoiceHint('Microphone access was denied. You can still type your expense.');
      } else if (event?.error !== 'aborted') {
        setVoiceHint('Could not hear speech. Please try again or type.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isPending) return;

    const trimmed = inputText.trim();
    if (!trimmed && !attachedFile) {
      setComposerError('Type what you spent or attach a receipt photo.');
      return;
    }

    setComposerError('');
    const fileToSend = attachedFile;
    const noteToSend = trimmed;
    const wasVoice = usedVoiceRef.current && !fileToSend;

    if (fileToSend) {
      appendMessage({
        type: 'user-image',
        fileName: fileToSend.name,
        fileSize: fileToSend.size,
        previewSrc: previewUrl,
        text: noteToSend || null,
      });
    } else {
      appendMessage({
        type: 'user-text',
        text: noteToSend,
      });
    }

    setInputText('');
    usedVoiceRef.current = false;
    setAttachedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setPendingLabel(fileToSend ? 'Reading' : 'Saving');
    setIsPending(true);

    try {
      let reply;
      if (fileToSend) {
        const { file: processed } = await downscaleReceiptImage(fileToSend);
        const formData = new FormData();
        formData.append('image', processed, processed.name);
        if (noteToSend) formData.append('note', noteToSend);
        reply = await apiFetch('/intake/image', {
          method: 'POST',
          body: formData,
        });
      } else if (wasVoice) {
        reply = await apiFetch('/intake/voice', {
          method: 'POST',
          body: JSON.stringify({ transcript: noteToSend }),
        });
      } else {
        reply = await apiFetch('/intake/text', {
          method: 'POST',
          body: JSON.stringify({ note: noteToSend }),
        });
      }

      appendMessage({
        type: 'reply',
        reply,
        resolvedState: null,
      });
    } catch (err) {
      appendMessage({
        type: 'error',
        message: mapClientError(err),
        isAuthError: err instanceof ApiError && err.status === 401,
      });
    } finally {
      setIsPending(false);
    }
  }

  async function handleUndo(msgId, expenseId) {
    setBusyActionId(msgId);
    try {
      await apiFetch(`/expenses/${expenseId}`, { method: 'DELETE' });
      updateMessageState(msgId, { resolvedState: 'undone' });
    } catch (err) {
      setComposerError(mapClientError(err));
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleAnswer(msgId, expenseId, field, value) {
    if (!value && value !== 0) return;
    setBusyActionId(msgId);
    try {
      const reply = await apiFetch(`/expenses/${expenseId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ field, value: String(value) }),
      });
      updateMessageState(msgId, { resolvedState: 'answered' });
      appendMessage({
        type: 'reply',
        reply,
        resolvedState: null,
      });
    } catch (err) {
      setComposerError(mapClientError(err));
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleKeepBoth(msgId, expense) {
    if (!expense.amount || !expense.expenseDate) {
      setEditingItem({ msgId, expense, mode: 'resolve' });
      return;
    }
    setBusyActionId(msgId);
    try {
      const res = await apiFetch(`/expenses/${expense.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'keep_both',
          fields: {
            amount: Number(expense.amount),
            expenseDate: expense.expenseDate,
          },
        }),
      });
      updateMessageState(msgId, { resolvedState: 'kept_both' });
      if (res?.expense) {
        appendMessage({
          type: 'reply',
          reply: {
            kind: 'logged',
            message: `Saved both ✓ ₹${res.expense.amount}${res.expense.merchant ? ` at ${res.expense.merchant}` : ''}`,
            expense: res.expense,
            actions: ['undo', 'edit'],
          },
          resolvedState: null,
        });
      }
    } catch (err) {
      setComposerError(mapClientError(err));
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDiscard(msgId, expenseId) {
    setBusyActionId(msgId);
    try {
      await apiFetch(`/expenses/${expenseId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action: 'discard' }),
      });
      updateMessageState(msgId, { resolvedState: 'discarded' });
    } catch (err) {
      setComposerError(mapClientError(err));
    } finally {
      setBusyActionId(null);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-gutter-md py-gutter-lg lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-lg">
      <header className="rv-rise flex flex-col gap-gutter-xs max-w-prose">
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
          Add expense
        </h1>
        <p className="font-body text-body-lg text-on-surface-variant">
          Send a receipt photo, type what you spent, or speak—ReceiptVault records it and asks only if something is unclear.
        </p>
      </header>

      <section
        aria-label="Expense chat"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rv-rise bg-surface-container-lowest text-on-card border ${
          isDragging ? 'border-primary ring-2 ring-primary/30' : 'border-outline-variant'
        } rounded-xl p-gutter-lg flex flex-col gap-gutter-lg`}
      >
        {/* Conversation Stream */}
        <div className="flex flex-col gap-gutter-md min-h-[220px]" aria-live="polite">
          {messages.length === 0 && !isPending && (
            <div className="rounded-xl bg-surface border border-dashed border-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-xs">
              <span className="material-symbols-outlined text-title-lg text-primary" aria-hidden="true">
                receipt_long
              </span>
              <p className="font-title text-title-sm text-on-surface">
                Ready when you are
              </p>
              <p className="font-body text-body-md text-on-surface-variant max-w-md">
                Type a quick note like &ldquo;paid 180 at Blue Kettle Cafe yesterday&rdquo;, speak, or drop a receipt photo here.
              </p>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.type === 'user-text') {
              return (
                <div
                  key={msg.id}
                  className="rv-msg self-end max-w-md bg-sidebar text-on-sidebar rounded-xl px-gutter-md py-gutter-sm"
                >
                  <p className="font-body text-body-lg break-words">{msg.text}</p>
                </div>
              );
            }

            if (msg.type === 'user-image') {
              return (
                <div
                  key={msg.id}
                  className="rv-msg self-end max-w-md bg-sidebar text-on-sidebar rounded-xl p-gutter-sm flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center gap-gutter-md">
                    <div className="w-14 h-14 rounded-lg bg-secondary-dark flex items-center justify-center shrink-0 overflow-hidden">
                      <span className="material-symbols-outlined text-title-lg text-lime-accent" aria-hidden="true">
                        receipt_long
                      </span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-label-lg text-on-sidebar truncate">
                        {msg.fileName}
                      </span>
                      <span className="font-body text-body-md text-on-sidebar-muted">
                        Image preview · {formatFileSize(msg.fileSize)}
                      </span>
                    </div>
                  </div>
                  {msg.text && (
                    <p className="font-body text-body-md text-on-sidebar px-gutter-xs break-words">
                      {msg.text}
                    </p>
                  )}
                </div>
              );
            }

            if (msg.type === 'error') {
              return (
                <div
                  key={msg.id}
                  role="alert"
                  className="rv-msg self-start max-w-md bg-over-budget-container text-on-over-budget-container rounded-xl p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <p className="font-body text-body-md">{msg.message}</p>
                  {msg.isAuthError && (
                    <Link
                      to="/signin"
                      className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] self-start"
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              );
            }

            if (msg.type === 'reply') {
              const { reply, resolvedState } = msg;
              const expense = reply.expense;
              const busy = busyActionId === msg.id;

              if (reply.kind === 'logged') {
                return (
                  <div
                    key={msg.id}
                    className="rv-msg self-start max-w-md bg-surface text-on-surface border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-sm"
                  >
                    <p className="font-title text-title-sm text-primary">{reply.message}</p>
                    {expense?.categorySource === 'habit' && resolvedState !== 'undone' && (
                      <p className="font-body text-body-md text-on-surface-variant">
                        {expense.category?.name} is from your past choice.
                      </p>
                    )}
                    {resolvedState === 'undone' ? (
                      <p className="font-body text-body-md text-on-surface-variant">
                        Undone — entry removed.
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUndo(msg.id, expense.id)}
                          className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-sm min-h-[44px] hover:bg-surface-container disabled:opacity-60"
                        >
                          <span>Undo</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingItem({ msgId: msg.id, expense, mode: 'edit' })}
                          className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-sm min-h-[44px] hover:bg-surface-container disabled:opacity-60"
                        >
                          <span>Change</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              if (reply.kind === 'question') {
                const field = reply.question?.field;
                // Decide later has its own button below, so it is not repeated as a chip
                const chips = (reply.question?.chips || []).filter((c) => c.value !== 'later');
                const customVal = questionInputs[msg.id] ?? '';

                return (
                  <div
                    key={msg.id}
                    className="rv-msg self-start max-w-md bg-surface text-on-surface border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-sm"
                  >
                    <p className="font-title text-title-sm text-on-surface">{reply.message}</p>
                    {resolvedState === 'later' && (
                      <p className="font-body text-body-md text-on-surface-variant">
                        Saved in Review for later.
                      </p>
                    )}
                    {resolvedState === 'answered' && (
                      <p className="font-body text-body-md text-on-surface-variant">
                        Answered.
                      </p>
                    )}
                    {!resolvedState && (
                      <>
                        <div className="flex flex-wrap items-center gap-gutter-sm">
                          {chips.map((chip, idx) => (
                            <button
                              key={`${chip.value}-${idx}`}
                              type="button"
                              disabled={busy}
                              onClick={() => handleAnswer(msg.id, expense.id, field, chip.value)}
                              className={`inline-flex items-center justify-center rounded-full px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] ${
                                idx === 0
                                  ? 'bg-lime-accent text-on-lime-accent hover:opacity-90'
                                  : 'bg-surface-container-lowest text-on-card border border-outline hover:bg-surface-container'
                              } disabled:opacity-60`}
                            >
                              <span>{chip.label}</span>
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateMessageState(msg.id, { resolvedState: 'later' })}
                            className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:bg-surface-container"
                          >
                            <span>Decide later</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-gutter-xs pt-gutter-xs">
                          <input
                            type={field === 'date' ? 'date' : 'number'}
                            step={field === 'date' ? undefined : '0.01'}
                            aria-label={field === 'date' ? 'Enter date' : 'Enter amount'}
                            placeholder={field === 'date' ? 'YYYY-MM-DD' : 'Or enter amount'}
                            value={customVal}
                            onChange={(e) =>
                              setQuestionInputs((prev) => ({ ...prev, [msg.id]: e.target.value }))
                            }
                            className="flex-1 rounded-full border border-outline bg-surface px-gutter-md py-gutter-xs text-base text-on-surface min-h-[44px]"
                          />
                          <button
                            type="button"
                            disabled={busy || !customVal}
                            onClick={() => handleAnswer(msg.id, expense.id, field, customVal)}
                            className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:opacity-90 disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              }

              if (reply.kind === 'duplicate') {
                return (
                  <div
                    key={msg.id}
                    className="rv-msg self-start max-w-md bg-review-badge text-on-review-badge rounded-xl p-gutter-md flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center gap-gutter-xs">
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        content_copy
                      </span>
                      <span className="font-title text-title-sm">Possible duplicate detected</span>
                    </div>
                    <p className="font-body text-body-md">{reply.message}</p>
                    {resolvedState === 'kept_both' && (
                      <p className="font-body text-body-md">Kept both entries.</p>
                    )}
                    {resolvedState === 'discarded' && (
                      <p className="font-body text-body-md">Discarded this duplicate.</p>
                    )}
                    {!resolvedState && (
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleKeepBoth(msg.id, expense)}
                          className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:opacity-90 disabled:opacity-60"
                        >
                          <span>Keep both</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDiscard(msg.id, expense.id)}
                          className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:bg-surface-container disabled:opacity-60"
                        >
                          <span>Discard</span>
                        </button>
                        {reply.duplicateOf && (
                          <button
                            type="button"
                            onClick={() => setViewingEarlier(reply.duplicateOf)}
                            className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:bg-surface-container"
                          >
                            <span>View earlier</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              // Held (NEEDS_REVIEW without a 1-tap question)
              return (
                <div
                  key={msg.id}
                  className="rv-msg self-start max-w-md bg-surface text-on-surface border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <span className="inline-flex items-center self-start rounded-full bg-review-badge text-on-review-badge px-gutter-sm py-gutter-xs font-label text-label-sm">
                    {reasonLabel(expense?.reviewReason)}
                  </span>
                  <p className="font-title text-title-sm text-on-surface">{reply.message}</p>
                  {resolvedState === 'fixed' ? (
                    <p className="font-body text-body-md text-primary">Fixed and logged.</p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingItem({ msgId: msg.id, expense, mode: 'resolve' })
                        }
                        className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:opacity-90"
                      >
                        <span>Fix now</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            return null;
          })}

          {isPending && (
            <div
              className="rv-msg self-start bg-surface border border-outline-variant rounded-full px-gutter-md py-gutter-sm inline-flex items-center gap-gutter-xs"
              aria-label={pendingLabel}
              role="status"
            >
              <span className="font-body text-body-md text-on-surface-variant mr-gutter-xs">
                {pendingLabel}
              </span>
              <span className="rv-dot-1 w-2 h-2 rounded-full bg-primary inline-block" />
              <span className="rv-dot-2 w-2 h-2 rounded-full bg-primary inline-block" />
              <span className="rv-dot-3 w-2 h-2 rounded-full bg-primary inline-block" />
            </div>
          )}

          <div ref={streamEndRef} />
        </div>

        {/* Bottom Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-outline-variant pt-gutter-md flex flex-col gap-gutter-sm"
        >
          {attachedFile && (
            <div className="flex items-center justify-between gap-gutter-md rounded-xl bg-surface border border-outline-variant p-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Receipt preview"
                    className="w-12 h-12 rounded-lg object-cover shrink-0 border border-outline-variant"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-secondary-dark flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-md text-lime-accent" aria-hidden="true">
                      receipt_long
                    </span>
                  </div>
                )}
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-lg text-on-surface truncate">
                    {attachedFile.name}
                  </span>
                  <span className="font-body text-body-md text-on-surface-variant">
                    {formatFileSize(attachedFile.size)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRemoveFile}
                className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-sm min-h-[44px] hover:bg-surface-container shrink-0"
              >
                Remove
              </button>
            </div>
          )}

          {composerError && (
            <p role="alert" className="font-body text-body-md text-over-budget-text">
              {composerError}
            </p>
          )}

          <label htmlFor="expense-chat-input" className="font-label text-label-lg text-on-card">
            Describe your expense or attach a receipt
          </label>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
            <input
              id="expense-chat-input"
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (!e.target.value) usedVoiceRef.current = false;
              }}
              placeholder="Type amount, place, or note..."
              className="flex-1 rounded-full border border-outline bg-surface px-gutter-md py-gutter-sm font-body text-base text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-primary min-h-[44px]"
            />

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSelectFile(file);
              }}
              className="hidden"
              aria-label="Choose receipt image"
            />

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  attach_file
                </span>
                <span>Attach receipt</span>
              </button>

              {speechSupported && (
                <button
                  type="button"
                  onClick={handleSpeak}
                  aria-pressed={isListening}
                  className={`inline-flex items-center justify-center gap-gutter-xs rounded-full border px-gutter-md py-gutter-sm font-label text-label-lg min-h-[44px] ${
                    isListening
                      ? 'bg-sidebar text-on-sidebar border-sidebar'
                      : 'bg-surface-container-lowest text-on-card border-outline hover:bg-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {isListening ? 'mic_off' : 'mic'}
                  </span>
                  <span>{isListening ? 'Listening...' : 'Speak'}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:opacity-90 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  send
                </span>
                <span>Send</span>
              </button>
            </div>
          </div>

          {!speechSupported && (
            <p
              data-testid="voice-unsupported-hint"
              className="font-body text-body-md text-on-surface-variant"
            >
              Voice input isn&apos;t supported in this browser.
            </p>
          )}
          {speechSupported && voiceHint && (
            <p className="font-body text-body-md text-on-surface-variant">{voiceHint}</p>
          )}
        </form>
      </section>

      {editingItem && (
        <EditExpenseModal
          expense={editingItem.expense}
          categories={categories}
          onClose={() => setEditingItem(null)}
          onDuplicate={({ message, expense, duplicateOf }) => {
            updateMessageState(editingItem.msgId, {
              reply: { kind: 'duplicate', message, expense, duplicateOf },
            });
            setEditingItem(null);
          }}
          onSaved={(updated) => {
            if (editingItem.mode === 'resolve') {
              updateMessageState(editingItem.msgId, { resolvedState: 'fixed' });
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === editingItem.msgId
                    ? {
                        ...m,
                        reply: {
                          ...m.reply,
                          expense: updated,
                          message: `Updated ✓ ₹${updated.amount}${updated.merchant ? ` at ${updated.merchant}` : ''}`,
                        },
                      }
                    : m,
                ),
              );
            }
            setEditingItem(null);
          }}
        />
      )}

      {viewingEarlier && (
        <DuplicateEarlierModal
          duplicateOf={viewingEarlier}
          onClose={() => setViewingEarlier(null)}
        />
      )}
    </div>
  );
}
