# pooplessons on a phone

The site's own pages inside a Capacitor shell, for iOS and Android. Bundle
id `com.pooplessons.app`. This is the first slice: the shell, the pages it
shows and logging in from it. **It has never run on a phone or a simulator.**
It is not ready for either store.

## What is here

- `capacitor.config.ts`: the app's id and name, and `www` as the folder its
  pages come from.
- `pnpm build` (`scripts/build-app.mjs`) builds the site's pages for the app
  into `www/`. They differ from the website's in three ways, all decided at
  build time:
  - They are the **clean edition** (`PUBLIC_EDITION=clean`), which does not
    swear. See `apps/site/src/brand.ts`.
  - They find the server at `https://pooplessons.com`
    (`PUBLIC_API_ORIGIN`) and log in with a token the app keeps, because the
    website's cookie cannot follow a page that the website did not serve.
    See `apps/site/src/client/server.ts`.
  - They leave out the shop and anything about buying Pro. Apple wants a
    digital subscription sold through its own purchase, which is not built.
- The server's side of logging in from an app is in the site:
  `src/middleware.ts` lets Capacitor's two origins call `/api`, and Better
  Auth's bearer plug-in answers a log-in with a token.

## What has been checked

In a desktop browser only: the built `www/` served from one address, the
site's server at another, with the first named in `APP_ORIGINS`. Signing up,
the emailed link, logging in, starting a course, a lesson and logging out
all worked with a token and no cookie, and every address showed its own page
when the server handed back the front page's file for all of them, as
Capacitor may.

## What has not been done

- `ios/` and `android/` do not exist yet. On a Mac with Xcode:
  `pnpm --filter @pooplessons/mobile exec cap add ios`. With Android Studio:
  `pnpm --filter @pooplessons/mobile exec cap add android`. Commit what they
  make.
- An icon and a splash screen.
- The token is kept in the web view's `localStorage`. It should move to the
  phone's own store (`@capacitor/preferences`, or the keychain).
- The link in a confirmation email opens the website, not the app. The app
  says to come back and log in.
- Buying Pro (Apple's and Google's own purchases), reminders, and reading a
  lesson offline. The last two are also what make an app more than a
  website in a wrapper, which Apple rejects.
- The message for a free account at its course limit comes from the server
  and still mentions Pro.
