import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader.jsx';
import { useAuth } from '../lib/authContext.jsx';
import '../styles/motion-home.css';

const TITLE = 'ReceiptVault — Snap it. Send it. Expense recorded.';
const SWITCH_MS = 220;

const AUDIENCES = [
  {
    icon: 'school',
    title: 'Students',
    text: 'Track hostel, mess, chai, and book expenses in seconds so your monthly allowance lasts.',
  },
  {
    icon: 'work_outline',
    title: 'Freelancers',
    text: 'Keep client travel, internet, and software bills attached to every entry for tax time.',
  },
  {
    icon: 'folder_open',
    title: 'Anyone who loses receipts',
    text: 'Never dig through faded paper slips or chat screenshots when you need a warranty or refund.',
  },
];

const STEPS = [
  {
    title: 'Snap, type, or speak',
    text: 'Upload a photo of your bill or write a quick line like "paid 450 at Tiffin House".',
  },
  {
    title: 'ReceiptVault saves the proof',
    text: 'The amount, merchant, category, and receipt image are stored together automatically.',
  },
  {
    title: 'Review only what is unclear',
    text: 'If details are unclear or it looks like a duplicate, it waits calmly in your Review queue.',
  },
];

const FEATURES = [
  {
    key: 'ask',
    title: 'Ask only what is missing',
    desc: 'If you leave out the amount or date, you get one simple question.',
    example: '"paid rent today" → How much did you pay?',
  },
  {
    key: 'proof',
    title: 'Keep the proof attached',
    desc: 'Every receipt photo stays linked to its rupee entry so you can zoom in anytime.',
    example: 'tiffin-house-bill.jpg → ₹450 · Food · 26 Nov',
  },
  {
    key: 'repeat',
    title: 'Catch repeat receipts',
    desc: 'Spot matching amounts and merchants before they inflate your monthly total.',
    example: 'Possible duplicate: ₹450 at Tiffin House → Keep both or Discard',
  },
  {
    key: 'budgets',
    title: 'Show where money went',
    desc: 'Track Food, Transport, Shopping, and Bills against clear monthly limits.',
    example: 'Shopping: ₹4,870 / ₹4,000 (Over by ₹870)',
  },
];

const QUESTIONS = [
  {
    question: 'Do I have to upload a receipt for every expense?',
    answer: 'No. You can type or speak an expense without a photo and attach the bill later.',
  },
  {
    question: 'What happens if I log the same bill twice?',
    answer:
      'ReceiptVault spots matching amounts and dates and asks you to Keep both or Discard the duplicate.',
  },
  {
    question: 'Can I export my expenses?',
    answer:
      'Yes, you can download a clean CSV of your filtered expenses anytime from All expenses.',
  },
];

const HEADING = 'font-headline text-headline-lg-mobile lg:text-headline-lg';
const LIME_BUTTON =
  'inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-xl py-gutter-md font-label text-label-lg transition-opacity duration-state-change hover:opacity-90';

/** Adds is-visible once a section is mostly in view, as in the design. */
function Reveal({ className, children, ...props }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setVisible(true);
        observer.disconnect();
      },
      { threshold: 0.12 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} className={`rv-reveal ${visible ? 'is-visible' : ''} ${className}`} {...props}>
      {children}
    </section>
  );
}

function Hero({ mainLink }) {
  return (
    <section className="rv-dotted-bg py-gutter-xl md:py-section px-gutter-md lg:px-gutter-xl">
      <div className="max-w-4xl mx-auto flex flex-col items-center text-center gap-gutter-lg">
        <span className="rv-rise rv-stagger-1 inline-flex items-center gap-gutter-xs rounded-full bg-sidebar text-lime-accent px-gutter-md py-gutter-xs font-label text-label-lg">
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            receipt_long
          </span>
          Expense tracker that keeps the receipt
        </span>
        <h1 className="rv-rise rv-stagger-2 font-headline text-headline-lg-mobile lg:text-display-lg text-on-surface flex flex-col items-center">
          <span>Snap it. Send it.</span>
          <span className="text-hero-green">Expense recorded.</span>
        </h1>
        <p className="rv-rise rv-stagger-3 font-body text-body-lg text-on-surface-variant max-w-2xl text-pretty">
          Send a photo of your receipt, or just type or say it. ReceiptVault records the details,
          keeps the proof, and asks only if something is unclear.
        </p>
        <div className="rv-rise rv-stagger-3 flex flex-wrap items-center justify-center gap-gutter-md">
          <Link to={mainLink.to} className={LIME_BUTTON}>
            {mainLink.label}
          </Link>
          <a
            href="#how-it-works"
            className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-xl py-gutter-md font-label text-label-lg hover:bg-surface-container"
          >
            See how it works
          </a>
        </div>

        {/* Phone-style example, first on phones and in the middle from lg */}
        <div className="relative w-full max-w-3xl mt-gutter-md lg:mt-gutter-lg pt-gutter-sm pb-gutter-sm flex flex-col lg:flex-row items-center justify-center gap-gutter-md lg:gap-gutter-lg">
          <div className="w-full max-w-sm lg:order-2 bg-sidebar text-on-sidebar rounded-xl p-gutter-md border border-secondary-dark flex flex-col gap-gutter-md text-left">
            <div className="flex items-center justify-between border-b border-secondary-dark pb-gutter-sm">
              <span className="font-label text-label-lg text-on-sidebar">ReceiptVault Chat</span>
              <span className="font-label text-label-sm text-lime-accent">Example</span>
            </div>
            <div className="self-end bg-secondary-dark text-on-secondary-dark rounded-xl p-gutter-sm max-w-xs flex flex-col gap-gutter-xs">
              <div className="rounded-lg bg-sidebar p-gutter-sm flex items-center gap-gutter-sm border border-outline-variant">
                <span
                  className="material-symbols-outlined text-title-lg text-lime-accent"
                  aria-hidden="true"
                >
                  receipt_long
                </span>
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-on-sidebar">
                    tiffin-house-bill.jpg
                  </span>
                  <span className="font-body text-label-sm text-on-sidebar-muted">
                    Receipt attached
                  </span>
                </div>
              </div>
              <span className="font-body text-body-md text-on-sidebar">
                Paid 450 at Tiffin House last night
              </span>
            </div>
            <div className="self-start bg-surface-container-lowest text-on-card rounded-xl p-gutter-md max-w-xs flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-primary">
                Done ✓ ₹450 at Tiffin House
              </span>
              <span className="font-body text-body-md text-on-surface-variant">
                Food · 26 Nov · Bill saved
              </span>
            </div>
          </div>
          <div className="rv-float-1 w-full max-w-sm lg:w-56 lg:order-1 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md flex flex-col items-start gap-gutter-xs text-left">
            <span className="inline-flex items-center rounded-full bg-surface-container text-on-surface-variant px-gutter-sm py-gutter-xs font-label text-label-sm">
              Example
            </span>
            <span className="font-label text-label-lg text-on-surface-variant">November spend</span>
            <span className="font-headline text-title-lg text-on-card tabular-nums">₹18,420</span>
          </div>
          <div className="rv-float-2 w-full max-w-sm lg:w-56 lg:order-3 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md flex flex-col items-start gap-gutter-xs text-left">
            <span className="inline-flex items-center rounded-full bg-review-badge text-on-review-badge px-gutter-sm py-gutter-xs font-label text-label-sm">
              Example
            </span>
            <span className="font-label text-label-lg text-on-card">Duplicate check</span>
            <span className="font-body text-body-md text-on-surface-variant">
              ₹450 Tiffin House matched
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureTabs() {
  const [selected, setSelected] = useState(FEATURES[0]);
  const [shown, setShown] = useState(FEATURES[0]);

  // The text swaps while the preview is faded out
  useEffect(() => {
    if (selected === shown) return undefined;
    const timer = setTimeout(() => setShown(selected), SWITCH_MS);
    return () => clearTimeout(timer);
  }, [selected, shown]);

  function handleKeyDown(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next =
      FEATURES[(FEATURES.indexOf(selected) + step + FEATURES.length) % FEATURES.length];
    setSelected(next);
    document.getElementById(`feature-${next.key}`)?.focus();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
      <div
        role="tablist"
        aria-label="What it does for you"
        aria-orientation="vertical"
        onKeyDown={handleKeyDown}
        className="lg:col-span-5 flex flex-col gap-gutter-sm"
      >
        {FEATURES.map((feature) => {
          const active = feature === selected;
          return (
            <button
              key={feature.key}
              id={`feature-${feature.key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="feature-preview"
              tabIndex={active ? 0 : -1}
              onClick={() => setSelected(feature)}
              className={`rv-feature-btn text-left rounded-full px-gutter-lg py-gutter-md font-title text-title-sm transition-colors duration-300 ${
                active
                  ? 'bg-sidebar text-lime-accent'
                  : 'bg-surface-container-lowest text-on-card border border-outline hover:bg-surface-container'
              }`}
            >
              {feature.title}
            </button>
          );
        })}
      </div>
      <div
        id="feature-preview"
        role="tabpanel"
        aria-labelledby={`feature-${shown.key}`}
        className={`${selected === shown ? '' : 'is-switching'} lg:col-span-7 bg-surface-container text-on-surface rounded-xl p-gutter-xl flex flex-col justify-center gap-gutter-md`}
      >
        <h3 className="font-headline text-title-lg text-on-surface">{shown.title}</h3>
        <p className="font-body text-body-lg text-on-surface-variant">{shown.desc}</p>
        <div className="rounded-full bg-surface-container-lowest text-on-card border border-outline-variant px-gutter-lg py-gutter-md">
          <p className="font-body text-body-lg text-on-card">{shown.example}</p>
        </div>
      </div>
    </div>
  );
}

function Footer() {
  return (
    <footer className="relative border-t border-outline-variant py-gutter-xl px-gutter-md lg:px-gutter-xl">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
        <span className="font-label text-label-lg text-on-surface">ReceiptVault</span>
        <p className="rv-credit flex items-center justify-center gap-gutter-xs font-label text-label-sm text-on-surface-variant absolute bottom-2 inset-x-0 sm:left-auto sm:right-3 sm:justify-end">
          <span>Made with</span>
          <span role="img" aria-label="love">
            ❤️
          </span>
          <span>by Anishka</span>
        </p>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  const { status, logout } = useAuth();
  const signedIn = status === 'authenticated';
  const mainLink = signedIn
    ? { to: '/app', label: 'Go to dashboard' }
    : { to: '/signup', label: 'Try it' };

  useEffect(() => {
    const before = document.title;
    document.title = TITLE;
    return () => {
      document.title = before;
    };
  }, []);

  return (
    <div className="rv-home bg-surface text-on-surface font-body min-h-dvh antialiased">
      <PublicHeader signedIn={signedIn} mainLink={mainLink} onSignOut={logout} />
      <main id="top" className="flex flex-col">
        <Hero mainLink={mainLink} />

        <Reveal className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-gutter-xl md:py-section flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className={`${HEADING} text-on-surface`}>Built for everyday proof</h2>
            <p className="font-body text-body-lg text-on-surface-variant">
              Keep every rupee and its bill together without spreadsheets.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            {AUDIENCES.map(({ icon, title, text }) => (
              <article
                key={title}
                className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-sm h-full transition-transform duration-500 ease-out hover:-translate-y-1"
              >
                <span
                  className="material-symbols-outlined text-title-lg text-primary"
                  aria-hidden="true"
                >
                  {icon}
                </span>
                <h3 className="font-title text-title-md text-on-card">{title}</h3>
                <p className="font-body text-body-lg text-on-surface-variant">{text}</p>
              </article>
            ))}
          </div>
        </Reveal>

        <Reveal
          id="how-it-works"
          className="bg-sidebar text-on-sidebar py-gutter-xl md:py-section px-gutter-md lg:px-gutter-xl"
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <span className="inline-flex self-start items-center rounded-full bg-secondary-dark text-lime-accent px-gutter-md py-gutter-xs font-label text-label-sm">
                Simple workflow
              </span>
              <h2 className={`${HEADING} text-on-sidebar`}>How it works</h2>
              <p className="font-body text-body-lg text-on-sidebar-muted">
                Three simple steps from purchase to saved proof.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {STEPS.map(({ title, text }, index) => (
                <article
                  key={title}
                  className="bg-secondary-dark text-on-secondary-dark rounded-xl p-gutter-lg flex flex-col gap-gutter-sm h-full transition-transform duration-500 ease-out hover:-translate-y-1"
                >
                  <span className="inline-flex self-start items-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-md py-gutter-xs font-label text-label-sm">
                    Step {index + 1}
                  </span>
                  <h3 className="font-title text-title-md text-on-sidebar">{title}</h3>
                  <p className="font-body text-body-lg text-on-sidebar-muted">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </Reveal>

        <Reveal
          id="features"
          className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-gutter-xl md:py-section flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-col gap-gutter-xs">
            <h2 className={`${HEADING} text-on-surface`}>What it does for you</h2>
            <p className="font-body text-body-lg text-on-surface-variant">
              Click any item to see how ReceiptVault handles real-world entries.
            </p>
          </div>
          <FeatureTabs />
        </Reveal>

        <Reveal
          id="questions"
          className="bg-surface-container py-gutter-xl md:py-section px-gutter-md lg:px-gutter-xl"
        >
          <div className="max-w-4xl mx-auto flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className={`${HEADING} text-on-surface`}>Questions</h2>
              <p className="font-body text-body-lg text-on-surface-variant">
                Straight answers for first-time users.
              </p>
            </div>
            <div className="flex flex-col gap-gutter-md">
              {QUESTIONS.map(({ question, answer }) => (
                <article
                  key={question}
                  className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-xs transition-transform duration-500 ease-out hover:-translate-y-0.5"
                >
                  <h3 className="font-title text-title-md text-on-card">{question}</h3>
                  <p className="font-body text-body-lg text-on-surface-variant">{answer}</p>
                </article>
              ))}
            </div>
          </div>
        </Reveal>

        <Reveal className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-gutter-xl md:py-section">
          <div className="bg-sidebar text-on-sidebar rounded-xl p-gutter-xl flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs max-w-xl">
              <h2 className={`${HEADING} text-on-sidebar`}>
                Start keeping your receipts in one place
              </h2>
              <p className="font-body text-body-lg text-on-sidebar-muted">
                Create a free account and add your first expense.
              </p>
            </div>
            <Link to={mainLink.to} className={`${LIME_BUTTON} shrink-0`}>
              {mainLink.label}
            </Link>
          </div>
        </Reveal>
      </main>
      <Footer />
    </div>
  );
}
