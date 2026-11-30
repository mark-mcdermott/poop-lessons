import { useEffect } from 'react';
import { useMe } from '../client/useMe';
import { AccountPage } from './AccountPage';
import { CoursePage } from './CoursePage';
import { Home } from './Home';
import { LessonPage } from './LessonPage';
import { Footer, Masthead, type PageName } from './Masthead';
import { ProgressPage } from './ProgressPage';
import { ReviewPage } from './ReviewPage';
import { ShopPage } from './ShopPage';

/** Pages that are only for somebody logged in. Anybody else is sent to log in. */
const PRIVATE: readonly PageName[] = ['course', 'learn', 'review', 'progress'];

/**
 * A page of the app. Each address is its own prerendered page that mounts
 * this with its name; who is logged in is asked once, here, and handed down.
 */
export function App({ page }: { page: PageName }) {
  const account = useMe();
  const shut = PRIVATE.includes(page) && account.me === null;

  useEffect(() => {
    if (shut) window.location.replace('/account/');
  }, [shut]);

  return (
    <>
      <Masthead me={account.me} page={page} />
      {page === 'shop' ? (
        <ShopPage />
      ) : shut || (account.me === undefined && page !== 'home') ? (
        <main className="wrap" aria-busy="true" />
      ) : page === 'home' ? (
        <Home {...account} />
      ) : page === 'course' ? (
        <CoursePage {...account} />
      ) : page === 'learn' ? (
        <LessonPage {...account} />
      ) : page === 'review' ? (
        <ReviewPage {...account} />
      ) : page === 'progress' ? (
        <ProgressPage {...account} />
      ) : (
        <AccountPage {...account} />
      )}
      <Footer />
    </>
  );
}
