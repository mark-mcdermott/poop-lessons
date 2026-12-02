import { ADMIN_EMAILS } from 'astro:env/server';
import type { SignedInUser } from './session';

// Who runs the site. Kept apart from everything that asks, so that anything may ask.

/** The addresses of whoever runs the site, as ADMIN_EMAILS lists them. */
export function adminEmails(): string[] {
  return (ADMIN_EMAILS ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/** Whether an account is one that runs the site. An address has to be confirmed before it can log in, so the address is enough. */
export function isAdmin(account: Pick<SignedInUser, 'email'>): boolean {
  return adminEmails().includes(account.email.toLowerCase());
}
