import type { APIRoute } from 'astro';
import type Stripe from 'stripe';
import { STRIPE_WEBHOOK_SECRET } from 'astro:env/server';
import { getStripe, handleStripeEvent } from '../../../server/billing';
import { tellBuyer } from '../../../server/claim';
import { fulfil } from '../../../server/shop/fulfil';
import { json } from '../../../server/site';

export const prerender = false;

/**
 * Stripe calls this when a checkout finishes, and when a subscription starts,
 * changes or ends. Only a request it signed is acted on. A checkout that
 * names an order is the shop's; any other is for Pro.
 */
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
  const shopOrder =
    (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') &&
    event.data.object.metadata?.order;
  if (shopOrder) await fulfil(event.data.object as Stripe.Checkout.Session);
  // A guest who bought is sent their link from here, where there is a request to build its address from.
  else await handleStripeEvent(event, stripe, (guest, email) => tellBuyer(request, guest, email));
  return json({ received: true });
};
