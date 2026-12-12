import { Component, type ErrorInfo, type ReactNode } from 'react';
import { tryAgain } from '../client/again';
import { remembered } from '../client/remembered';

/**
 * What stands round a whole page, for when drawing it goes wrong. Without this, one thing a page did not expect
 * takes everything off the screen, masthead and all, and leaves a blank sheet of the page's colour with no way to
 * know what happened or what to do.
 *
 * The first time, the page is loaded again without a word: what usually trips a page is something kept from an
 * earlier visit, and that is thrown away first. If it goes wrong again straight after, this says so plainly and
 * offers the two things that can be done.
 */
export class Crash extends Component<{ children: ReactNode }, { broke: boolean; again: boolean }> {
  state = { broke: false, again: false };

  static getDerivedStateFromError() {
    return { broke: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('The page could not be drawn.', error, info.componentStack);
    // What is kept between visits is only ever a first guess, and a guess from an older version of the site is
    // the likeliest thing to have tripped this one. It is asked for afresh after the page loads again.
    remembered.forget();
    this.setState({ again: tryAgain() });
  }

  render() {
    if (!this.state.broke) return this.props.children;
    // While it loads again there is nothing to say; the page's own colour is better than a message that flashes.
    if (this.state.again) return <main className="wrap" aria-busy="true" />;
    return (
      <main className="wrap stack" style={{ paddingBlock: '3rem', maxWidth: '34rem' }}>
        <h1>This page tripped over something.</h1>
        <p>Nothing of yours is lost. Loading it again usually sets it right.</p>
        <p>
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Load it again
          </button>{' '}
          <a className="button quiet" href="/">
            Front page
          </a>
        </p>
      </main>
    );
  }
}
