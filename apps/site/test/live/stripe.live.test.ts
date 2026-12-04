import Stripe from 'stripe';
import { describe, expect, it } from 'vitest';
import { cancelAndRefund } from '../../src/server/billing';

// Against Stripe itself, in a sandbox: `pnpm test:live`, with STRIPE_TEST_KEY
// set to a sandbox secret key. It is skipped otherwise, and refuses a live
// key. It makes a product, a price, a customer and a paid subscription of its
// own, and cleans nothing of yours.
//
// What it is for: the one thing a stand-in cannot show. That cancelling a
// second plan and refunding it works against the real API, and that doing it
// again, and again, refunds once.

const key = process.env.STRIPE_TEST_KEY;
const sandbox = Boolean(key?.startsWith('sk_test_'));

describe.skipIf(!sandbox)('Stripe, for real, in a sandbox', () => {
  it('cancels a second plan and refunds its invoice once, however many times it is asked', { timeout: 120_000 }, async () => {
    const stripe = new Stripe(key!);
    const product = await stripe.products.create({ name: `Poop Lessons live test ${new Date().toISOString()}` });
    const price = await stripe.prices.create({ product: product.id, unit_amount: 700, currency: 'usd', recurring: { interval: 'month' } });
    const customer = await stripe.customers.create({ email: 'live-test@example.com' });
    const card = await stripe.paymentMethods.attach('pm_card_visa', { customer: customer.id });
    const sub = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], default_payment_method: card.id });
    expect(sub.status).toBe('active');

    await cancelAndRefund(stripe, sub.id);
    await cancelAndRefund(stripe, sub.id);
    await Promise.all([cancelAndRefund(stripe, sub.id), cancelAndRefund(stripe, sub.id)]);

    const after = await stripe.subscriptions.retrieve(sub.id);
    expect(after.status).toBe('canceled');
    expect(after.metadata.second_plan).toBe('yes');
    const invoice = typeof after.latest_invoice === 'string' ? after.latest_invoice : after.latest_invoice!.id!;
    const paid = await stripe.invoicePayments.list({ invoice, limit: 10 });
    expect(paid.data.length).toBeGreaterThan(0);
    for (const one of paid.data) {
      const intent = one.payment!.payment_intent!;
      const refunds = await stripe.refunds.list({ payment_intent: typeof intent === 'string' ? intent : intent.id, limit: 10 });
      expect(refunds.data).toHaveLength(1);
      expect(refunds.data[0]).toMatchObject({ amount: 700, status: 'succeeded' });
    }
    await stripe.products.update(product.id, { active: false });
  });
});
