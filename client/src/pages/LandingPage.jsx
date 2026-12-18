import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PublicHeader from '../components/PublicHeader.jsx';
import { PaperReceipt, RecordedCard } from '../components/ReceiptArt.jsx';
import { useAuth } from '../lib/authContext.jsx';
import '../styles/motion-home.css';

const TITLE = 'ReceiptVault — Snap it. Send it. Expense recorded.';
const SWITCH_MS = 160;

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

const HEADING =
  'font-display font-semibold tracking-[-0.02em] text-[32px] leading-[38px] lg:text-[44px] lg:leading-[50px]';
const LIME_BUTTON =
  'inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-xl py-gutter-md font-label text-label-lg transition-opacity duration-state-change hover:bg-lime-hover';

function Hero({ mainLink }) {
  return (
    <section className="on-dark bg-sidebar text-on-sidebar overflow-hidden">
      <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center pt-gutter-xl pb-[72px] lg:pt-[72px] lg:pb-[112px]">
        <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
          <h1 className="rv-rise rv-stagger-1 font-display font-semibold text-[44px] leading-[48px] lg:text-[68px] lg:leading-[72px] tracking-[-0.03em] flex flex-col">
            <span>Snap it. Send it.</span>
            <span className="text-lime-accent">Expense recorded.</span>
          </h1>
          <p className="rv-rise rv-stagger-2 font-body text-[18px] leading-7 text-on-sidebar-muted max-w-xl">
            Send a photo of your receipt, or just type or say it. ReceiptVault records the details,
            keeps the proof, and asks only if something is unclear.
          </p>
          <div className="rv-rise rv-stagger-3 flex flex-wrap items-center gap-gutter-md">
            <Link to={mainLink.to} className={LIME_BUTTON}>
              {mainLink.label}
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center rounded-full border border-white/25 text-on-sidebar px-gutter-xl py-gutter-md font-label text-label-lg hover:bg-white/5"
            >
              See how it works
            </a>
          </div>
        </div>

        {/* The one staged moment: the bill prints, then the app answers */}
        <div className="lg:col-span-6 flex justify-center lg:justify-end">
          <figure className="relative w-full max-w-[340px] lg:max-w-[392px] pb-[52px]">
            <div className="h-[10px] rounded-full bg-black/50 shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] -mx-gutter-sm" />
            <div className="rv-print -mt-[5px] px-gutter-sm">
              <PaperReceipt />
            </div>
            <RecordedCard className="rv-recorded absolute bottom-0 left-0 sm:-left-gutter-xl" />
            <figcaption className="sr-only">
              Example: a ₹450 bill from Tiffin House becomes a saved expense.
            </figcaption>
          </figure>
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
    const next = FEATURES[(FEATURES.indexOf(selected) + step + FEATURES.length) % FEATURES.length];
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
        className={`${selected === shown ? '' : 'is-switching'} lg:col-span-7 bg-surface-container-lowest border border-outline-variant shadow-card text-on-surface rounded-xl p-gutter-lg sm:p-gutter-xl flex flex-col justify-center gap-gutter-md`}
      >
        <h3 className="font-headline text-title-lg text-on-surface">{shown.title}</h3>
        <p className="font-body text-body-lg text-on-surface-variant">{shown.desc}</p>
        <div className="rounded-lg bg-surface-container text-on-card px-gutter-lg py-gutter-md">
          <p className="font-body text-body-lg text-on-card">{shown.example}</p>
        </div>
      </div>
    </div>
  );
}

function Footer() {
  return (
    <footer className="relative border-t border-outline-variant py-gutter-xl">
      <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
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

        <section className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-[56px] md:py-[96px] flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className={`${HEADING} text-on-surface`}>Built for everyday proof</h2>
            <p className="font-body text-body-lg text-on-surface-variant">
              Keep every rupee and its bill together without spreadsheets.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 border-t border-outline divide-y md:divide-y-0 md:divide-x divide-outline">
            {AUDIENCES.map(({ icon, title, text }) => (
              <article
                key={title}
                className="py-gutter-lg md:px-gutter-xl md:first:pl-0 md:last:pr-0 flex flex-col gap-gutter-sm"
              >
                <span
                  className="material-symbols-outlined text-[28px] text-hero-green"
                  aria-hidden="true"
                >
                  {icon}
                </span>
                <h3 className="font-title text-title-md text-on-surface">{title}</h3>
                <p className="font-body text-body-lg text-on-surface-variant">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="how-it-works"
          className="on-dark bg-sidebar text-on-sidebar py-[56px] md:py-[96px]"
        >
          <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl flex flex-col gap-gutter-xl">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className={`${HEADING} text-on-sidebar`}>How it works</h2>
              <p className="font-body text-body-lg text-on-sidebar-muted">
                Three simple steps from purchase to saved proof.
              </p>
            </div>
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-xl">
              {STEPS.map(({ title, text }, index) => (
                <li
                  key={title}
                  className="flex flex-col gap-gutter-sm border-t border-white/15 pt-gutter-lg"
                >
                  <span
                    aria-hidden="true"
                    className="font-display font-semibold text-[44px] leading-none text-lime-accent"
                  >
                    {index + 1}
                  </span>
                  <h3 className="font-title text-title-lg text-on-sidebar">{title}</h3>
                  <p className="font-body text-body-lg text-on-sidebar-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="features"
          className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-[56px] md:py-[96px] flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-col gap-gutter-xs">
            <h2 className={`${HEADING} text-on-surface`}>What it does for you</h2>
            <p className="font-body text-body-lg text-on-surface-variant">
              Choose one to see how ReceiptVault handles it.
            </p>
          </div>
          <FeatureTabs />
        </section>

        <section
          id="questions"
          className="bg-surface-container py-[56px] md:py-[96px]"
        >
          <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className={`${HEADING} text-on-surface`}>Questions</h2>
              <p className="font-body text-body-lg text-on-surface-variant">
                Straight answers for first-time users.
              </p>
            </div>
            <div className="border-t border-outline divide-y divide-outline">
              {QUESTIONS.map(({ question, answer }) => (
                <article
                  key={question}
                  className="py-gutter-lg grid grid-cols-1 md:grid-cols-2 gap-gutter-xs md:gap-gutter-xl"
                >
                  <h3 className="font-title text-title-md text-on-surface">{question}</h3>
                  <p className="font-body text-body-lg text-on-surface-variant">{answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="max-w-6xl mx-auto w-full px-gutter-md lg:px-gutter-xl py-[56px] md:py-[96px]">
          <div className="on-dark bg-sidebar text-on-sidebar rounded-xl shadow-raised p-gutter-xl lg:p-[56px] flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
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
        </section>
      </main>
      <Footer />
    </div>
  );
}
