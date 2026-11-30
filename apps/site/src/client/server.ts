// Where the page finds the server, and how it says who is asking.
//
// On the website the answer is "here, with the cookie", and nothing in this
// file does anything. In the phone apps the pages are files inside the app:
// the server is the website, somewhere else, and its cookie cannot follow.
// So an app build is told the server's address (PUBLIC_API_ORIGIN), and logs
// in with a token it keeps itself and sends in a header. The pattern is
// boombapbot's.

/** The website's address in an app build, with no slash at the end. Empty on the website itself. */
export const SERVER: string = (import.meta.env.PUBLIC_API_ORIGIN ?? '').replace(/\/$/, '');

/** True in a build that runs inside a phone app. */
export const IN_APP: boolean = SERVER !== '';

const TOKEN_KEY = 'pooplessons.session';

/** The token an app is logged in with. The website never has one. */
export const session = {
  get(): string | null {
    if (!IN_APP) return null;
    try {
      return window.localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string | null): void {
    try {
      if (token) window.localStorage.setItem(TOKEN_KEY, token);
      else window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // A phone that will not keep it still has it until the app closes.
    }
  },
};

/** A path on the server, as this build reaches it. */
export function onServer(path: string): string {
  return `${SERVER}${path}`;
}

/** A page of the website itself, for the links an app opens outside itself. */
export function onWebsite(path: string): string {
  return IN_APP ? `${SERVER}${path}` : path;
}

/** What a request carries to say who is asking, beyond the cookie a page of the website has. */
export function sessionHeaders(): Record<string, string> {
  const token = session.get();
  return token ? { authorization: `Bearer ${token}` } : {};
}
