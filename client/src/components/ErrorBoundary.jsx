import { Component } from 'react';

/** If a page breaks, say so and offer a way on, instead of leaving a blank screen. */
export default class ErrorBoundary extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidUpdate(previous) {
    // Going to another page gives it a fresh start
    if (this.state.broken && previous.resetKey !== this.props.resetKey) {
      this.setState({ broken: false });
    }
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div
        role="alert"
        className="max-w-xl mx-auto px-gutter-md py-section flex flex-col items-start gap-gutter-md"
      >
        <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile text-on-surface">
          This page stopped working
        </h1>
        <p className="font-body text-body-lg text-on-surface-variant">
          Your saved expenses are safe. Load the page again to carry on.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-lime-hover min-h-[44px]"
        >
          Load again
        </button>
      </div>
    );
  }
}
