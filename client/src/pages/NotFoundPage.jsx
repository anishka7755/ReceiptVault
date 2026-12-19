import { Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';

/** Any address that does not exist, with or without the app around it. */
export default function NotFoundPage({ inApp = false }) {
  const content = (
    <div className="max-w-xl mx-auto px-gutter-md py-section flex flex-col items-start gap-gutter-md">
      <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
        Page not found
      </h1>
      <p className="font-body text-body-lg text-on-surface-variant">
        This address does not lead anywhere. It may have moved, or have a typing mistake.
      </p>
      <Link
        to={inApp ? '/app' : '/'}
        className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-lime-hover min-h-[44px]"
      >
        {inApp ? 'Go to Dashboard' : 'Go to the home page'}
      </Link>
    </div>
  );
  if (inApp) return content;
  return (
    <div className="bg-surface min-h-dvh">
      <header className="on-dark bg-sidebar text-on-sidebar px-gutter-md lg:px-gutter-xl h-14 flex items-center">
        <Link to="/" className="inline-flex items-center min-h-[44px] rounded-lg">
          <Logo />
        </Link>
      </header>
      <main>{content}</main>
    </div>
  );
}
