import type { APIRoute } from 'astro';
import type Stripe from 'stripe';
import { STRIPE_WEBHOOK_SECRET } from 'astro:env/server';
import { getStripe, handleStripeEvent } from '../../../server/billing';
import { json } from '../../../server/site';

export const prerender = false;

/** Stripe calls this when a subscription starts, changes or ends. Only a request it signed is acted on. */
export const POST: APIRoute = async ({ request }) => {
  const stripe = getStripe();
  if (!stripe || !STRIPE_WEBHOOK_SECRET) return json({ message: 'Payments are not set up.' }, 503);
  const signature = request.headers.get('stripe-signature');
  if (!signature) return json({ message: 'This request is not signed.' }, 400);

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), signature, STRIPE_WEBHOOK_SECRET);
  } catch {
    return json({ message: 'The signature does not match.' }, 400);
  }
  await handleStripeEvent(event, stripe);
  return json({ received: true });
};
