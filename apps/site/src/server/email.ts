import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { formatPrice, type Address } from '@pooplessons/shop';
import { EMAIL_FROM, EMAIL_OUTBOX, PUBLIC_SITE_URL, RESEND_API_KEY, SUPPORT_EMAIL } from 'astro:env/server';
import { Resend } from 'resend';
import { PROFESSOR_CAPITAL } from '../brand';

/** How long a link in an email works. The emails say so, and the auth config uses it. */
export const LINK_LIFETIME_SECONDS = 60 * 60;

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * With EMAIL_OUTBOX set, mail is written to that folder and nothing is sent.
 * That is how tests read their links, and how sign-up can be
 * tried on a laptop before a sending domain exists.
 */
async function fileInOutbox(folder: string, message: EmailMessage): Promise<void> {
  await mkdir(folder, { recursive: true });
  // Written under another name and then renamed, so whoever reads the folder never finds half a message.
  const file = join(folder, `${Date.now()}-${randomUUID()}.json`);
  await writeFile(`${file}.part`, JSON.stringify(message, null, 2));
  await rename(`${file}.part`, file);
}

/**
 * Throws when the message did not go, so a caller cannot take silence for
 * success. Better Auth sends the verification email in the background, so a
 * failure there is logged and sign-up still answers 200: the account page
 * always offers to send it again for that reason.
 */
let standIn: ((message: EmailMessage) => Promise<void>) | null = null;

/** Puts something else in the place of sending, for tests. Null puts sending back. */
export function useEmailSender(another: ((message: EmailMessage) => Promise<void>) | null): void {
  standIn = another;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  if (standIn) return standIn(message);
  if (EMAIL_OUTBOX) {
    await fileInOutbox(EMAIL_OUTBOX, message);
    return;
  }
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    throw new Error('RESEND_API_KEY and EMAIL_FROM must both be set to send email. Nothing was sent.');
  }
  const { error } = await new Resend(RESEND_API_KEY).emails.send({ from: EMAIL_FROM, ...message });
  if (error) throw new Error(`Resend refused the message: ${error.message}`);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

interface LinkEmail {
  to: string;
  subject: string;
  /** What the link is for. */
  lead: string;
  action: string;
  url: string;
  /** What happens if the reader did not ask for this. */
  otherwise: string;
  /** False for a link to the site itself, which carries nothing that runs out. */
  expires?: boolean;
}

const SIGN_OFF = 'Poop Lessons is one person and a lot of coffee.';
const BODY_STYLE =
  "font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.6;color:#392417;max-width:480px";
const NOTE_STYLE = 'font-size:14px;color:#6b5a4e';

function linkEmail({ to, subject, lead, action, url, otherwise, expires = true }: LinkEmail): EmailMessage {
  const href = escapeHtml(url);
  const note = expires ? `The link works for an hour. ${otherwise}` : otherwise;
  return {
    to,
    subject,
    text: `${lead}\n\n${url}\n\n${note}\n\n${SIGN_OFF}\n`,
    html: `<div style="${BODY_STYLE}">
  <p>${escapeHtml(lead)}</p>
  <p><a href="${href}" style="display:inline-block;background:#392417;color:#fcf6eb;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">${escapeHtml(action)}</a></p>
  <p style="${NOTE_STYLE}">${escapeHtml(note)}</p>
  <p style="${NOTE_STYLE}">${SIGN_OFF}</p>
</div>`,
  };
}

export async function sendVerificationEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'Confirm your email for Poop Lessons',
      lead: 'Someone, hopefully you, made a Poop Lessons account with this address. Confirm it is yours and you are in.',
      action: 'Confirm my email',
      url,
      otherwise: 'If that was not you, ignore this and nothing happens.',
    }),
  );
}

export async function sendPasswordResetEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'Reset your Poop Lessons password',
      lead: 'Here is the link to choose a new password for your Poop Lessons account.',
      action: 'Choose a new password',
      url,
      otherwise: 'If you did not ask for it, ignore this and your password stays as it is.',
    }),
  );
}

/**
 * To an address that already has an account, when somebody signs up with it
 * again. The page they signed up on says only to check the inbox, as it does
 * for a new address, so this is where its owner learns what happened.
 */
export async function sendExistingAccountEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'You already have a Poop Lessons account',
      lead: 'Someone, hopefully you, tried to make a Poop Lessons account with this address. It already has one, so no new account was made. Log in with the password you chose before, or choose a new one here.',
      action: 'Choose a new password',
      url,
      otherwise: 'If that was not you, ignore this. Nobody got in and nothing changed.',
      expires: false,
    }),
  );
}

/** What an order confirmation says. The amounts are in cents, as the order keeps them. */
export interface OrderEmail {
  to: string;
  /** The order's public id, which is what the buyer quotes if they write in. */
  order: string;
  items: Array<{ name: string; label: string; quantity: number; priceCents: number }>;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  address: Address;
}

function addressLines(address: Address): string[] {
  const place = [address.city, address.state, address.postalCode].filter(Boolean).join(', ');
  return [address.name, address.line1, address.line2, place, address.country].flatMap((line) => (line ? [line] : []));
}

/**
 * To the buyer, once Stripe has their money: what they bought, what it cost
 * and where it is going. It is the shop's own receipt, sent whether or not
 * Stripe is set to send one of its own.
 */
export async function sendOrderEmail(order: OrderEmail): Promise<void> {
  const lines = order.items.map((item) => ({
    what: `${item.quantity} × ${item.name}${item.label ? `, ${item.label}` : ''}`,
    cost: formatPrice(item.priceCents * item.quantity),
  }));
  const sums = [
    { what: 'Subtotal', cost: formatPrice(order.subtotalCents) },
    { what: 'Shipping', cost: formatPrice(order.shippingCents) },
    { what: 'Total', cost: formatPrice(order.totalCents) },
  ];
  const lead = 'Thank you. Your order is paid and on its way to the printer.';
  const wait = 'Each piece is printed when it is ordered, so allow a few days before it ships.';
  const reference = `Your order is ${order.order}. Quote that if you need to ask about it.`;
  const picture = PUBLIC_SITE_URL
    ? `<p><img src="${escapeHtml(PUBLIC_SITE_URL)}/brand/professor-poo-email.png" width="120" height="163" alt="${escapeHtml(PROFESSOR_CAPITAL)}" style="display:block"></p>`
    : '';
  const row = ({ what, cost }: { what: string; cost: string }, bold = false) =>
    `<tr><td style="padding:6px 16px 6px 0${bold ? ';font-weight:700' : ''}">${escapeHtml(what)}</td><td align="right" style="padding:6px 0${bold ? ';font-weight:700' : ''}">${escapeHtml(cost)}</td></tr>`;

  await sendEmail({
    to: order.to,
    subject: 'Your Poop Lessons order',
    text: [
      lead,
      '',
      ...lines.map((line) => `${line.what}  ${line.cost}`),
      '',
      ...sums.map((sum) => `${sum.what}  ${sum.cost}`),
      '',
      'Going to:',
      ...addressLines(order.address),
      '',
      wait,
      '',
      reference,
      '',
      SIGN_OFF,
    ].join('\n'),
    html: `<div style="${BODY_STYLE}">${picture}<p>${escapeHtml(lead)}</p><table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:420px">${lines.map((line) => row(line)).join('')}<tr><td colspan="2" style="border-top:2px solid #392417;padding:0;font-size:0;line-height:0">&nbsp;</td></tr>${sums.map((sum, index) => row(sum, index === sums.length - 1)).join('')}</table><p><strong>Going to</strong><br>${addressLines(order.address).map(escapeHtml).join('<br>')}</p><p>${escapeHtml(wait)}</p><p style="${NOTE_STYLE}">${escapeHtml(reference)}</p><p style="${NOTE_STYLE}">${escapeHtml(SIGN_OFF)}</p></div>`,
  });
}

/** A link that logs its opener in: the way in with no password. */
export async function sendSignInLinkEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'Your link to Poop Lessons',
      lead: 'Here is your link to Poop Lessons. Open it and you are in, with no password to remember.',
      action: 'Log me in',
      url,
      otherwise: 'If you did not ask for this, ignore it and nothing happens.',
    }),
  );
}

/** A link that makes what a guest did into an account with this address. */
export async function sendSaveProgressEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'Keep your Poop Lessons progress',
      lead: 'Open this link to keep everything you have done on Poop Lessons under this address. After that you can get back to it from anywhere.',
      action: 'Keep my progress',
      url,
      otherwise: 'If you did not ask for this, ignore it and nothing happens.',
    }),
  );
}

/** To the address a guest gave at the checkout: Pro is on, and this link makes it an account that can be got back to. */
export async function sendActivateProEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'Your Poop Lessons Pro is on. One more step',
      lead: 'Thank you for going Pro. It is on already, in the browser you bought it in. Open this link in that same browser to put Pro, and everything you have done, under this address, so you can get back to it from anywhere. It only works there: that is how we know the purchase is yours.',
      action: 'Secure my account',
      url,
      otherwise: `You can change or cancel the plan from Account in that browser at any time. If you can no longer get to it, ${SUPPORT_EMAIL ? `write to ${SUPPORT_EMAIL}` : 'reply to this email'} and we will help. If you did not buy Pro, ignore this.`,
    }),
  );
}

/** Told to an address that already has an account, when a guest asks to keep their progress under it. */
export async function sendJoinAccountEmail(to: string, url: string): Promise<void> {
  await sendEmail(
    linkEmail({
      to,
      subject: 'You already have a Poop Lessons account',
      lead: 'Somebody, hopefully you, used this address on Poop Lessons as a guest, and it already has an account. Open this link in the browser you were using as a guest to log in. You will then be asked whether to bring what you did there to your account.',
      action: 'Log in',
      url,
      otherwise: 'If that was not you, ignore this and nothing changes.',
    }),
  );
}
