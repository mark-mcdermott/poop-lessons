import { useEffect } from 'react';
import { IN_APP } from '../client/server';
import { useMe } from '../client/useMe';
import { AccountPage } from './AccountPage';
import { CoursePage } from './CoursePage';
import { CoursesPage } from './CoursesPage';
import { DashboardPage } from './DashboardPage';
import { Home } from './Home';
import { LessonPage } from './LessonPage';
import { FeedbackPage } from './FeedbackPage';
import { Footer, Masthead, type PageName } from './Masthead';
import { PricingPage } from './PricingPage';
import { ProductPage } from './ProductPage';
import { ProfilePage } from './ProfilePage';
import { ProgressPage } from './ProgressPage';
import { ReviewPage } from './ReviewPage';
import { SettingsPage } from './SettingsPage';
import { ShopPage } from './ShopPage';

/** Pages that are only for somebody logged in. Anybody else is sent to log in. */
const PRIVATE: readonly PageName[] = ['dashboard', 'courses', 'course', 'learn', 'review', 'progress', 'profile', 'settings', 'feedback'];

/**
 * A page of the app. Each address is its own prerendered page that mounts
 * this with its name; who is logged in is asked once, here, and handed down.
 */
const PAGES: readonly PageName[] = ['dashboard', 'courses', 'course', 'learn', 'review', 'progress', 'profile', 'settings', 'login', 'account', 'shop', 'feedback', 'pricing'];

/**
 * The page an address names. A phone app may be handed the front page's file
 * for every address it asks for, so there the address decides, not the file.
 */
function pageAt(pathname: string): PageName {
  const first = pathname.split('/').find(Boolean);
  return PAGES.find((name) => name === first) ?? 'home';
}

export function App({ page: built, extras }: { page: PageName; /** More pictures of a product, for its own page. */ extras?: string[] }) {
  const account = useMe();
  const page = IN_APP ? pageAt(window.location.pathname) : built;
  const shut = PRIVATE.includes(page) && account.me === null;

  useEffect(() => {
    if (shut) window.location.replace('/login/');
  }, [shut]);

  return (
    <>
      <Masthead me={account.me} page={page === 'product' ? 'shop' : page} />
      {page === 'shop' ? (
        <ShopPage />
      ) : page === 'product' ? (
        <ProductPage extras={extras} />
      ) : shut || (account.me === undefined && page !== 'home') ? (
        <main className="wrap" aria-busy="true" />
      ) : page === 'home' ? (
        <Home {...account} />
      ) : page === 'dashboard' ? (
        <DashboardPage {...account} />
      ) : page === 'courses' ? (
        <CoursesPage {...account} />
      ) : page === 'profile' ? (
        <ProfilePage {...account} />
      ) : page === 'settings' ? (
        <SettingsPage {...account} />
      ) : page === 'course' ? (
        <CoursePage {...account} />
      ) : page === 'learn' ? (
        <LessonPage {...account} />
      ) : page === 'review' ? (
        <ReviewPage {...account} />
      ) : page === 'progress' ? (
        <ProgressPage {...account} />
      ) : page === 'pricing' ? (
        <PricingPage {...account} />
      ) : page === 'feedback' ? (
        <FeedbackPage {...account} />
      ) : (
        <AccountPage {...account} />
      )}
      <Footer />
    </>
  );
}
