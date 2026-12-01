import { auth } from './auth';
import { remembered } from './remembered';

/** Logs out, forgets who was logged in, and goes back to the front page. */
export async function logOut(): Promise<void> {
  await auth.signOut();
  remembered.forget();
  window.location.assign('/');
}
